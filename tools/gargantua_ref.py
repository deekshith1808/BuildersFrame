"""
CPU reference renderer for the Gargantua lens pass (static/gargantua.js).

Why this exists: the GLSL in gargantua.js cannot be compiled/viewed inside a headless sandbox, so the exact same
algorithm is ported to numpy here. Parameters tuned on these images are copied 1:1 into the shader.
Units: Schwarzschild radius rs = 1. Null geodesics are integrated in the orbital plane with the Binet equation
    d2u/dphi2 + u = 1.5 u^2      (u = rs / r)
Visual approximations (NOT a GR simulation): thin-disk temperature profile, artistic Doppler exponent,
analytic photon-ring glow, procedural turbulence.
"""
import numpy as np, sys, math
from PIL import Image
from scipy.ndimage import gaussian_filter

F = np.float32
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def norm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def dot(a, b): return np.sum(a * b, axis=-1)
def fract(x): return x - np.floor(x)

# ---------- value noise (identical hash to the GLSL) ----------
def h3(p):
    p = fract(p * .3183099 + .1); p = p * 17.
    return fract(p[..., 0] * p[..., 1] * p[..., 2] * (p[..., 0] + p[..., 1] + p[..., 2]))
def n3(x):
    i = np.floor(x); f = x - i; f = f * f * (3 - 2 * f)
    def H(dx, dy, dz): return h3(i + np.array([dx, dy, dz], F))
    def mix(a, b, t): return a + (b - a) * t
    return mix(mix(mix(H(0,0,0), H(1,0,0), f[...,0]), mix(H(0,1,0), H(1,1,0), f[...,0]), f[...,1]),
               mix(mix(H(0,0,1), H(1,0,1), f[...,0]), mix(H(0,1,1), H(1,1,1), f[...,0]), f[...,1]), f[...,2])
def fbm3(p, octaves=4):
    a, s = .5, 0.
    for _ in range(octaves): s = s + a * n3(p); p = p * 2.03 + 7.1; a *= .5
    return s

# ---------- tunables (mirrored as uniforms in gargantua.js) ----------
P = dict(RIN=3.0, ROUT=8.6, STEPS=90, BMAX=14., BIN=10., DOPPLER=.62, GAIN=1.0, SPEED=1.0, RING=.20)

def bb(t):
    """Artistic blackbody-ish ramp, t ~ observed temperature (0..~1.6)."""
    t = np.maximum(t, 0)[..., None]
    c0 = np.array([.07, .012, .004], F); c1 = np.array([.85, .25, .05], F); c2 = np.array([1., .56, .2], F)
    c3 = np.array([1., .83, .56], F); c4 = np.array([.86, .9, 1.], F)
    c = c0 * 0 + c0 * (1 - sstep(0, .25, t)) * 0
    c = np.where(t < .3, c0 + (c1 - c0) * sstep(0, .3, t), c)
    c = np.where((t >= .3) & (t < .62), c1 + (c2 - c1) * sstep(.3, .62, t), c)
    c = np.where((t >= .62) & (t < 1.0), c2 + (c3 - c2) * sstep(.62, 1.0, t), c)
    c = np.where(t >= 1.0, c3 + (c4 - c3) * sstep(1.0, 1.7, t), c)
    return c

def disk_emission(pc, nd, dx, dy, dirp, time):
    rr = np.linalg.norm(pc, axis=-1)
    ang = np.arctan2(dot(pc, dy), dot(pc, dx))
    om = P['SPEED'] * 0.55 / np.power(rr, 1.5)          # differential (Keplerian-like) angular velocity
    a = ang - om * time
    q1 = np.stack([np.cos(a) * 2.4, np.sin(a) * 2.4, rr * .95], -1)
    a2 = a + 2.1 * np.log(rr)                             # logarithmic shear -> spiral filaments
    q2 = np.stack([np.cos(a2) * 6.0, np.sin(a2) * 6.0, rr * 2.9], -1)
    q3 = np.stack([np.cos(a) * 1.3, np.sin(a) * 1.3, rr * 9.], -1)   # fine concentric banding
    dens = .10 + 1.6 * fbm3(q1.astype(F)) ** 1.5 * (.35 + 1.1 * fbm3(q2.astype(F))) + .16 * (n3(q3.astype(F)) - .5)
    dens = np.clip(dens, .05, 1.8)
    x = np.sqrt(P['RIN'] / rr)
    Tn = np.power(P['RIN'] / rr, .75) * np.power(np.maximum(1 - x, 0), .25) / .486
    beta = np.sqrt(.5 / np.maximum(rr - 1, 1e-3))
    tdir = norm(np.cross(nd, pc))
    nobs = -dirp
    cth = dot(tdir, nobs)
    dopp = np.sqrt(1 - beta ** 2) / (1 - beta * cth)
    gg = np.sqrt(1 - 1 / rr)
    g = np.power(dopp * gg, P['DOPPLER'])
    Tobs = Tn * g
    L = dens * np.power(np.maximum(Tobs, 0), 3.4) * 1.55 * P['GAIN']
    edge = sstep(P['RIN'], P['RIN'] + .25, rr) * (1 - sstep(P['ROUT'] - 2.4, P['ROUT'], rr))
    col = bb(Tobs * 1.28) * (L * edge)[..., None]
    alpha = np.clip(.5 + .38 * dens, 0, .97) * edge
    return col, alpha

def bg_sky(d):
    lon = np.arctan2(d[:, 2], d[:, 0]); lat = np.arcsin(np.clip(d[:, 1], -1, 1))
    out = np.zeros(d.shape, F)
    for S, thr, size, br in [(260., .985, .0011, .9), (130., .99, .0015, 1.2), (60., .994, .0021, 1.6)]:
        gx, gy = lon * S, lat * S; cx, cy = np.floor(gx), np.floor(gy)
        hv = np.stack([cx, cy, cx * 0 + S], -1).astype(F)
        r1 = h3(hv * .137); r2 = h3(hv * .731 + 3.1); r3 = h3(hv * 1.7 + 9.2)
        px = (cx + .15 + .7 * r2); py = (cy + .15 + .7 * r3)
        dd = np.hypot((gx - px) / S * np.cos(lat), (gy - py) / S)
        star = np.where(r1 > thr, np.exp(-(dd / size) ** 2) * br * (.4 + 1.2 * ((r1 - thr) / (1 - thr))), 0)
        tint = np.stack([.8 + .2 * r2, .85 + .1 * r3, 1 - .25 * r2], -1)
        out += star[:, None] * tint
    q = d * 2.2
    c = fbm3(q.astype(F)); c2 = fbm3((q * 1.7 + 3).astype(F)); m = sstep(.42, .82, c)
    neb = np.stack([.5 * m, .13 * m, .4 * m], -1) * m[:, None] * 1.1 * .6 * .6
    neb += np.stack([0 * c2, .24 * sstep(.45, .85, c2), .46 * sstep(.45, .85, c2)], -1) * .85 * .6 * .6
    band = np.exp(-(d[:, 1] * 3.2 + .15 * np.sin(d[:, 0] * 3)) ** 2) * .14
    neb += np.array([.55, .6, .85], F) * (band * (.4 + fbm3((q * 3).astype(F))))[:, None] * .5 * .6
    return out + neb

def render(cam, look, fov=55., roll=0., W=480, H=270, t=0., nd=None, exposure=1., bloom=.6, steps=None, rin=None):
    cam = np.array(cam, F); look = np.array(look, F)
    fwd = norm(look - cam); up0 = np.array([0, 1, 0], F)
    right = norm(np.cross(fwd, up0)); up = np.cross(right, fwd)
    cr, sr = math.cos(math.radians(roll)), math.sin(math.radians(roll))
    right, up = right * cr + up * sr, -right * sr + up * cr
    th = math.tan(math.radians(fov) / 2)
    xs = (np.arange(W) + .5) / W * 2 - 1; ys = 1 - (np.arange(H) + .5) / H * 2
    X, Y = np.meshgrid(xs * th * W / H, ys * th)
    d = norm(fwd + X[..., None] * right + Y[..., None] * up).reshape(-1, 3).astype(F)
    N = d.shape[0]
    if nd is None: nd = np.array([0, math.cos(1.32), math.sin(1.32)], F)    # (0,.247,.969)?? see below
    nd = norm(np.array(nd, F))
    dx = norm(np.cross(nd, np.array([0, 0, 1], F))); dy = np.cross(nd, dx)
    steps = steps or P['STEPS']
    r0 = cam; R = np.linalg.norm(r0); e1 = r0 / R
    cps = d @ e1; tang = d - cps[:, None] * e1; sps = np.linalg.norm(tang, axis=1)
    sps = np.maximum(sps, 1e-5); e2 = tang / sps[:, None]
    b = R * sps
    # weak-field outgoing direction (used far from the hole and as the blend target)
    w = r0[None, :] - (d @ r0)[:, None] * d
    q = -norm(w)
    alpha_w = (1.0 / np.maximum(b, 1e-3)) * (1 - cps)
    d_weak = norm(d + (alpha_w[:, None] * q))
    dout = d_weak.copy(); col = np.zeros((N, 3), F); T = np.ones(N, F)
    full = b < P['BMAX']
    idx = np.where(full)[0]
    if idx.size:
        u = np.full(idx.size, 1 / R, F); up_ = (-u * cps[idx] / sps[idx]).astype(F); phi = np.zeros(idx.size, F)
        E1 = np.broadcast_to(e1, (idx.size, 3)); E2 = e2[idx]
        pPrev = np.broadcast_to(e1 * R, (idx.size, 3)).copy(); hPrev = pPrev @ nd
        alive = np.ones(idx.size, bool); hor = np.zeros(idx.size, bool); esc = np.zeros(idx.size, bool)
        ccol = np.zeros((idx.size, 3), F); cT = np.ones(idx.size, F); umaxA = u.copy()
        dfin = np.zeros((idx.size, 3), F)
        for i in range(steps):
            if not alive.any(): break
            dphi = (.11 + (.028 - .11) * sstep(.08, .7, u)).astype(F)
            a1 = -u + 1.5 * u * u
            um = u + .5 * dphi * up_; upm = up_ + .5 * dphi * a1; a2 = -um + 1.5 * um * um
            un = u + dphi * upm; upn = up_ + dphi * a2; phin = phi + dphi
            u = np.where(alive, un, u); up_ = np.where(alive, upn, up_); phi = np.where(alive, phin, phi)
            umaxA = np.maximum(umaxA, u)
            newh = alive & (u >= 1.0); hor |= newh; alive &= ~newh
            p = (np.cos(phi)[:, None] * E1 + np.sin(phi)[:, None] * E2) / np.maximum(u, 1e-4)[:, None]
            h = p @ nd
            cross = alive & (h * hPrev < 0)
            if cross.any():
                ci = np.where(cross)[0]
                f = hPrev[ci] / (hPrev[ci] - h[ci]); pc = pPrev[ci] + (p[ci] - pPrev[ci]) * f[:, None]
                rr = np.linalg.norm(pc, axis=1); ok = (rr > P['RIN']) & (rr < P['ROUT'])
                if ok.any():
                    cj = ci[ok]
                    dirp = norm(p[cj] - pPrev[cj])
                    ec, al = disk_emission(pc[ok], nd, dx, dy, dirp, t)
                    ccol[cj] += cT[cj][:, None] * ec * al[:, None]
                    cT[cj] *= (1 - al * .92)
            # puffy halo around the plane (cheap, no noise)
            rr2 = np.linalg.norm(p, axis=1)
            Hh = .10 + .045 * rr2
            inb = alive & (rr2 > P['RIN']) & (rr2 < P['ROUT'] + 1)
            if inb.any():
                dl = np.linalg.norm(p - pPrev, axis=1)
                gl = .075 * np.power(P['RIN'] / np.maximum(rr2, 1e-3), 1.7) * np.exp(-(h / Hh) ** 2) * dl
                ccol += (cT * inb * gl)[:, None] * bb(.55 * np.power(P['RIN'] / np.maximum(rr2, 1e-3), .75))
            pPrev = p; hPrev = h
            e = alive & (up_ < 0) & (u < .02)
            if e.any():
                dv = norm((-np.sin(phi)[:, None] * E1 + np.cos(phi)[:, None] * E2) * u[:, None] - (np.cos(phi)[:, None] * E1 + np.sin(phi)[:, None] * E2) * up_[:, None])
                dfin[e] = dv[e]; esc |= e; alive &= ~e
        dv = norm((-np.sin(phi)[:, None] * E1 + np.cos(phi)[:, None] * E2) * u[:, None] - (np.cos(phi)[:, None] * E1 + np.sin(phi)[:, None] * E2) * up_[:, None])
        dfin[alive] = dv[alive]
        bw = sstep(P['BIN'], P['BMAX'], b[idx])[:, None]
        dfull = norm(dfin * (1 - bw) + d_weak[idx] * bw)
        dout[idx] = dfull
        wgt = (1 - bw[:, 0])
        col[idx] = ccol * wgt[:, None]
        Tt = 1 - (1 - cT) * wgt; T[idx] = Tt
        # photon-ring glow (approximation of the n -> inf images) + dead-center horizon
        bc = 2.598076
        ring = (np.exp(-((b[idx] - bc) / .05) ** 2) + .22 * np.exp(-((b[idx] - bc - .12) / .16) ** 2)) * P['RING']
        wv = r0[None, :] - (d[idx] @ r0)[:, None] * d[idx]; tv = norm(np.cross(nd, norm(wv)))
        asym = .72 + .28 * np.clip(dot(tv, -d[idx]), -1, 1)
        col[idx] += (cT * cT * ring * asym * (1 - hor * 0.0) * wgt)[:, None] * np.array([1., .86, .68], F)
        # horizon -> pure black behind the disk layer
        Hmask = np.zeros(N, bool); Hmask[idx[hor & (wgt > .5)]] = True
    else: Hmask = np.zeros(N, bool)
    bgc = bg_sky(dout)
    bgc[Hmask] = 0
    img = col + T[:, None] * bgc
    img = img.reshape(H, W, 3) * exposure
    # bloom (gaussian pyramid stand-in for the dual-filter chain)
    lum = img.max(-1, keepdims=True); br = img * np.clip((lum - .9) / np.maximum(lum, 1e-3), 0, 1)
    bl = sum(gaussian_filter(br, (s * W / 480, s * W / 480, 0)) * wgt for s, wgt in [(2, .35), (6, .3), (16, .25), (40, .2)])
    img = img + bl * bloom
    # shoulder tone map on luminance + highlight desaturation
    l = img @ np.array([.2126, .7152, .0722], F); tt = .6
    l2 = np.where(l < tt, l, tt + (1 - tt) * (1 - np.exp(-(l - tt) / (1 - tt))))
    img = img * (l2 / np.maximum(l, 1e-4))[..., None]
    img = img + (l2[..., None] - img) * (sstep(.8, 4., l) * .55)[..., None]
    return np.clip(img, 0, 1)

def save(img, path): Image.fromarray((np.clip(img, 0, 1) ** (1 / 1.0) * 255).astype(np.uint8)).save(path)

if __name__ == '__main__':
    import os; os.makedirs('/home/claude/work/ref', exist_ok=True)
    # disk plane normal as used in the site: (0,0,1) rotated about X by -1.32 rad  => (0, .969, .247)
    ND = (0, .969, .247)
    shots = {
      'home_far':  dict(cam=(-9.6, .25, 19.2), look=(2.5, 0, -6)),
      'approach':  dict(cam=(-19, 5, 40), look=(0, 0, 0), fov=50),
      'orbit_hi':  dict(cam=(-2, 8.5, 31), look=(0, 0, 0), fov=48),
      'near_pass': dict(cam=(4, 3, -11.5), look=(0, 0, 0), fov=58),
      'closest':   dict(cam=(-6, 2.4, 9.0), look=(0, 0, 0), fov=62),
      'edge_on':   dict(cam=(-13, .9, 5.5), look=(0, 0, 0), fov=56, roll=7),
    }
    which = sys.argv[1:] or list(shots)
    for k in which:
        s = shots[k]; img = render(nd=ND, W=640, H=360, t=2.0, **s); save(img, f'/home/claude/work/ref/{k}.png'); print('saved', k)
