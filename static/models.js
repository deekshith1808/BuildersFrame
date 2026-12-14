/* Procedural PBR 3D Engineering Archetype Engine (Three.js r160, V4 Hardware Craft)
 * Exports window.BFModels = { mount(hostEl, problemOrDomain), pickSpec(problem), pick(domain) }
 * - 42 distinct PBR engineering assemblies across all BuildersFrame domains
 * - 5 procedural 256x256 Canvas PBR textures (brushed metal, carbon weave, solar wafer grid, PCB mask, optics coating)
 * - Calibrated Moonstone (#4C9DB0) & Vanilla Gold (#FFEBAF) plinths + deterministic per-problem instrumentation
 * - Binary .stl model_url loader with seamless procedural fallback, ACESFilmicToneMapping, PMREM studio reflections,
 *   drag-to-rotate, wheel zoom, double-click reset, reduced-motion support, and complete GPU disposal.
 */
window.BFModels = (() => {
  'use strict';

  const FINISHES = [
    { key: 'anodized_slate',  label: 'Anodized Slate',  color: 0x263342, metalness: 0.80, roughness: 0.28, clearcoat: 0.38 },
    { key: 'moonstone_alloy', label: 'Deep Moonstone',  color: 0x2c6473, metalness: 0.72, roughness: 0.26, clearcoat: 0.62 },
    { key: 'aerospace_white', label: 'Aerospace White', color: 0xe6ecf3, metalness: 0.26, roughness: 0.24, clearcoat: 0.68 },
    { key: 'titanium_silver', label: 'Titanium Alloy',  color: 0x9aa8ba, metalness: 0.88, roughness: 0.22, clearcoat: 0.28 },
    { key: 'cobalt_enamel',   label: 'Cobalt Enamel',   color: 0x1e4d8c, metalness: 0.66, roughness: 0.22, clearcoat: 0.85 },
    { key: 'carbon_graphite', label: 'Carbon Graphite', color: 0x1a2029, metalness: 0.54, roughness: 0.34, clearcoat: 0.44 },
  ];

  const ACCENTS = [
    { key: 'moonstone', hex: 0x7cc5d6, name: 'Moonstone Ice' },
    { key: 'vanilla',   hex: 0xffebaf, name: 'Vanilla Gold' },
    { key: 'emerald',   hex: 0x66ffb0, name: 'Bio Mint' },
    { key: 'cyan',      hex: 0x4c9db0, name: 'Deep Moonstone' },
    { key: 'crimson',   hex: 0xff6b8b, name: 'IR Beacon' },
    { key: 'violet',    hex: 0x9b8cff, name: 'UV Telemetry' },
    { key: 'teal',      hex: 0x34d399, name: 'Hydro Teal' },
    { key: 'gold',      hex: 0xfbbf24, name: 'Solar Amber' },
  ];

  const ARCHETYPES = {
    thermal_agri_drone:     { label: 'Thermal Agri-Drone',              grounded: false },
    lora_soil_tower:        { label: 'LoRa Soil-Probe Tower',           grounded: true  },
    solar_drip_valve:       { label: 'Solar Drip Valve',                grounded: true  },
    cold_chain_pod:         { label: 'Cold-Chain IoT Pod',              grounded: true  },
    wind_turbine:           { label: 'Wind Turbine',                    grounded: true  },
    solar_tracker:          { label: 'Dual-Axis Solar Tracker',         grounded: true  },
    microgrid_inverter:     { label: 'Microgrid Battery Inverter',      grounded: true  },
    hydro_turbine:          { label: 'Hydro / Tidal Turbine',           grounded: false },
    smart_streetlamp:       { label: 'Smart LED Streetlamp',            grounded: true  },
    ev_shuttle:             { label: 'Autonomous EV Shuttle',           grounded: true  },
    rail_crawler:           { label: 'Rail Track-Flaw Crawler',         grounded: true  },
    lidar_gantry:           { label: 'LiDAR Traffic Gantry',            grounded: true  },
    medical_drone:          { label: 'Cold-Chain Medical Drone',        grounded: false },
    wearable_ecg_patch:     { label: 'Wearable ECG / SpO2 Patch',       grounded: false },
    microfluidic_chip:      { label: 'Microfluidic Lab-on-Chip',        grounded: true  },
    bionic_hand:            { label: 'Bionic Prosthetic Hand',          grounded: true  },
    portable_ultrasound:    { label: 'Portable Ultrasound Scanner',     grounded: true  },
    ro_membrane_stack:      { label: 'Reverse-Osmosis Membrane Stack',  grounded: true  },
    usv_buoy:               { label: 'River-Quality USV Buoy',          grounded: false },
    water_condenser:        { label: 'Atmospheric Water Condenser',     grounded: true  },
    flood_radar_mast:       { label: 'Flood Radar Mast',                grounded: true  },
    tsunami_buoy:           { label: 'Tsunami / Seismic Buoy',          grounded: false },
    sar_hexacopter:         { label: 'SAR Thermal Hexacopter',          grounded: false },
    cubesat_observer:       { label: 'CubeSat Earth-Observer',          grounded: false },
    hsm_vault:              { label: 'Hardware HSM Zero-Trust Vault',   grounded: true  },
    packet_ids_prism:       { label: 'Packet-Flow IDS Prism',           grounded: false },
    audio_spectrogram_rig:  { label: 'Audio Deepfake Spectrogram Rig',  grounded: true  },
    braille_ereader:        { label: 'Refreshable Braille E-Reader',    grounded: true  },
    ar_stem_workbench:      { label: 'AR STEM Lab Workbench',           grounded: true  },
    sign_flex_glove:        { label: 'Sign-Language Flex Glove',        grounded: true  },
    ocean_skimmer:          { label: 'Autonomous Ocean Skimmer',        grounded: false },
    aeroponic_tower:        { label: 'Vertical Aeroponic Tower',        grounded: true  },
    waste_sorting_arm:      { label: 'AI Optical Waste-Sorting Arm',    grounded: true  },
    biogas_digester:        { label: 'Biogas Digester Dome',            grounded: true  },
    fintech_fraud_core:     { label: 'FinTech Fraud Graph Core',        grounded: false },
    warehouse_amr:          { label: 'Smart Warehouse AMR Robot',       grounded: true  },
    pipeline_acoustic_node: { label: 'Acoustic Pipeline Leak Node',     grounded: true  },
    eeg_bci_headset:        { label: 'EEG BCI Neuro-Headset',           grounded: false },
    smart_safety_helmet:    { label: 'Smart Safety / HUD Helmet',       grounded: true  },
    water_quality_analyzer: { label: 'Optical Water Quality Analyzer',  grounded: true  },
    pothole_dashcam_rig:    { label: 'Dashcam & IMU Road-Hazard Rig',   grounded: true  },
    quantum_cryo_core:      { label: 'Quantum-ML Cryo Chandelier',      grounded: false },
  };

  const DOMAIN_POOLS = {
    agri:     ['thermal_agri_drone', 'lora_soil_tower', 'solar_drip_valve', 'aeroponic_tower', 'cold_chain_pod'],
    energy:   ['wind_turbine', 'solar_tracker', 'microgrid_inverter', 'hydro_turbine', 'smart_streetlamp'],
    green:    ['waste_sorting_arm', 'biogas_digester', 'ocean_skimmer', 'aeroponic_tower', 'solar_tracker'],
    water:    ['ro_membrane_stack', 'pipeline_acoustic_node', 'usv_buoy', 'water_condenser', 'water_quality_analyzer'],
    health:   ['wearable_ecg_patch', 'microfluidic_chip', 'bionic_hand', 'portable_ultrasound', 'eeg_bci_headset', 'medical_drone'],
    mobility: ['ev_shuttle', 'warehouse_amr', 'lidar_gantry', 'rail_crawler', 'pothole_dashcam_rig'],
    disaster: ['sar_hexacopter', 'flood_radar_mast', 'tsunami_buoy', 'usv_buoy', 'medical_drone'],
    space:    ['cubesat_observer', 'sar_hexacopter', 'lidar_gantry', 'quantum_cryo_core'],
    cyber:    ['hsm_vault', 'packet_ids_prism', 'audio_spectrogram_rig', 'smart_safety_helmet'],
    edu:      ['ar_stem_workbench', 'braille_ereader', 'sign_flex_glove', 'smart_safety_helmet'],
    fintech:  ['fintech_fraud_core', 'hsm_vault', 'packet_ids_prism', 'audio_spectrogram_rig'],
    generic:  ['ar_stem_workbench', 'cubesat_observer', 'microgrid_inverter', 'packet_ids_prism'],
  };

  // Weighted keyword rules audited across all 180 seed problems
  const RULES = [
    ['quantum_cryo_core',      [/quantum/i, /qubit/i, /cryo/i]],
    ['eeg_bci_headset',        [/\beeg\b/i, /brain-computer/i, /\bbci\b/i, /motor-imagery/i, /neuro/i, /openbci/i]],
    ['sign_flex_glove',        [/sign.?language/i, /\bisl\b/i, /flex.?glove/i, /gesture.*translat/i, /\bdeaf\b/i]],
    ['braille_ereader',        [/braille/i, /tactile.*diagram/i, /tactile.*audio/i, /visually impaired/i, /\bblind\b/i, /screen.?reader/i]],
    ['audio_spectrogram_rig',  [/deepfake.*voice/i, /audio.*spoof/i, /voice.*clon/i, /spectrogram/i, /mfcc/i, /acoustic.*forensic/i, /cough-acoustic/i, /beehive/i]],
    ['pipeline_acoustic_node', [/pipeline.*leak/i, /acoustic.*leak/i, /hydrophone/i, /water.*pipe/i, /pipe.*burst/i, /jal jeevan/i, /\bfhtc\b/i, /rainwater.*harvest/i]],
    ['pothole_dashcam_rig',    [/pothole/i, /dashcam/i, /road.*surface/i, /road.*extraction/i, /road.*hazard/i, /blackspot/i, /two-wheeler.*warning/i]],
    ['rail_crawler',           [/\brail/i, /track.?flaw/i, /locomotive/i, /railway/i, /ultrasonic.*track/i]],
    ['warehouse_amr',          [/\bagv\b/i, /\bamr\b/i, /warehouse/i, /lidar-inertial/i, /\bslam\b/i, /forklift/i, /crater.?nav/i, /lunar\/martian/i]],
    ['bionic_hand',            [/prosthetic/i, /bionic/i, /physiotherapy/i, /range-of-motion/i, /rehab/i, /exoskeleton/i, /parkinson/i]],
    ['microfluidic_chip',      [/microfluidic/i, /lab-on-chip/i, /drug.*test/i, /breath-based/i, /adulterant/i, /hyperspectral.*microb/i, /food.*test/i, /anemia/i]],
    ['portable_ultrasound',    [/ultrasound/i, /antenatal/i, /maternal/i, /sonograph/i, /diagnostic.*scan/i, /\biv\b.*drip/i]],
    ['wearable_ecg_patch',     [/\becg\b/i, /\bspo2\b/i, /wearable.*health/i, /personal health/i, /stress.*monitor/i, /human activity/i, /arrhythmia/i, /medication adherence/i]],
    ['medical_drone',          [/medical.*drone/i, /rural.*health/i, /blood.*delivery/i, /ambulance.*drone/i, /public healthcare/i, /jaundice/i]],
    ['cold_chain_pod',         [/cold.?chain/i, /cold.?box/i, /cold.?storage/i, /cold.?room/i, /vaccine/i, /milk.*cool/i, /spoilage/i, /mandi/i, /packaging/i, /blood-bank/i, /grain silo/i]],
    ['lora_soil_tower',        [/soil.*moisture/i, /soil.*npk/i, /salinity/i, /root-zone/i, /farm-to-fork/i, /lorawan.*farm/i, /lora.*soil/i, /landslide/i]],
    ['solar_drip_valve',       [/drip.*irrigat/i, /drip.*valve/i, /solar.*drip/i, /solenoid.*valve/i, /spring revival/i, /aquifer.*recharge/i, /groundwater.*recharge/i, /fertigation/i, /borewell/i]],
    ['aeroponic_tower',        [/aeroponic/i, /hydroponic/i, /vertical.*farm/i, /greenhouse/i]],
    ['thermal_agri_drone',     [/crop.*pest/i, /leaf.*blight/i, /crop.*type/i, /moisture stress/i, /agri.?drone/i, /multispectral.*crop/i, /thermal.*agri/i, /tree.?canopy/i, /sapling/i, /orchard/i]],
    ['biogas_digester',        [/biogas/i, /digester/i, /anaerobic/i, /food.?waste/i, /compost/i, /methane/i]],
    ['waste_sorting_arm',      [/waste.?sort/i, /material recovery/i, /e-waste/i, /optical.*sort/i, /circular-material/i]],
    ['ocean_skimmer',          [/ocean.*plastic/i, /marine.*debris/i, /skimmer/i, /oil.*spill/i]],
    ['usv_buoy',               [/marine.*ecosystem/i, /\busv\b/i, /river.*quality/i, /\borca\b/i, /aquaculture/i, /surface.*vessel/i]],
    ['ro_membrane_stack',      [/reverse.?osmosis/i, /membrane/i, /desalinat/i, /greywater/i, /wastewater/i, /dye-house/i, /treatment.*plant/i]],
    ['water_condenser',        [/atmospheric.*water/i, /condenser/i, /urban heat/i, /cooling strateg/i, /passive cooling/i, /heat.*mitigat/i, /\bhvac\b/i]],
    ['water_quality_analyzer', [/turbidity/i, /residual chlorine/i, /\bpfas\b/i, /microplastic/i, /drinking water/i, /\btds\b/i, /water.*quality/i, /strip-based/i, /coliform/i]],
    ['tsunami_buoy',           [/tsunami/i, /seismic/i, /earthquake/i, /cyclone.*beacon/i, /sos.*beacon/i, /ocean.*buoy/i]],
    ['flood_radar_mast',       [/flash.?flood/i, /stormwater/i, /siltation/i, /river.*level/i, /waterlogging/i, /culvert/i, /septic-tank/i, /\bflood\b(?!.*deauth)/i]],
    ['sar_hexacopter',         [/hexacopter/i, /\bsar\b.*(?:thermal|drone|uav|rescue)/i, /search.*rescue/i, /forest fire/i, /wildfire/i, /relocation/i, /red zone/i, /single-pass drone/i, /3d flythrough/i, /height estimation/i, /vtol.*drone/i]],
    ['cubesat_observer',       [/satellite/i, /cubesat/i, /chandrayaan/i, /liss-iv/i, /remote sensing/i, /\bisro\b/i, /satnogs/i, /orbital.*debris/i, /optical flow.*imag/i, /cloud removal/i, /hcho/i, /ionospheric/i, /digital twin.*climate/i, /ndvi/i]],
    ['hydro_turbine',          [/hydro.*turbine/i, /tidal/i, /micro-hydro/i, /canal.*power/i]],
    ['solar_tracker',          [/solar.*track/i, /heliostat/i, /photovoltaic/i, /rooftop.*solar/i, /solar.*hotspot/i, /string-current/i, /mppt/i]],
    ['microgrid_inverter',     [/micro-?grid/i, /battery.*swap/i, /state-of-health/i, /lithium.*battery/i, /lifepo4/i, /solar.*trading/i, /net-metering/i, /inverter/i, /feeder.*grid/i, /ev.*charging/i]],
    ['wind_turbine',           [/wind.*turbine/i, /savonius/i, /darrieus/i, /offshore.*wind/i, /blade.*pitch/i]],
    ['smart_streetlamp',       [/street.?lamp/i, /street.?light/i, /smart.*pole/i, /urban.*lighting/i, /pm2\.5/i, /air.?quality.*pod/i]],
    ['lidar_gantry',           [/traffic.*route/i, /traffic.*signal/i, /border.*surveillance/i, /\bcctv\b/i, /gantry/i, /anpr/i, /retail.*intelligence/i, /queue management/i, /training centres/i, /drowsiness/i]],
    ['ev_shuttle',             [/dead reckoning/i, /wheelchair.*route/i, /transit/i, /ev.*shuttle/i, /public bus/i, /school bus/i, /autonomous.*vehicle/i]],
    ['smart_safety_helmet',    [/safety gear/i, /helmet/i, /conformal antenna/i, /welding/i, /skilled trades/i, /serious injury/i, /\bsif\b/i, /tactical.*comm/i]],
    ['hsm_vault',              [/cryptographic/i, /provenance/i, /legal.*document/i, /document.*auth/i, /\bhsm\b/i, /zero-trust/i, /zero-knowledge/i, /approval workflow/i, /compliance/i, /chain-of-custody/i, /idor/i, /land-record/i]],
    ['packet_ids_prism',       [/fake identity/i, /document screen/i, /security assessment/i, /intrusion/i, /packet/i, /firewall/i, /\bsbom\b/i, /typosquat/i, /evil-twin/i, /deauth/i, /counter-uas/i]],
    ['fintech_fraud_core',     [/\bupi\b/i, /fraud/i, /mule-account/i, /criminal network/i, /labour market/i, /skill demand/i, /micro-credit/i, /civic budget/i, /gst/i, /welfare scheme/i]],
    ['ar_stem_workbench',      [/stem/i, /logic lab/i, /embedded.*lab/i, /classroom/i, /gamified/i, /tribal school/i, /debugging sandbox/i, /circuit.*optics/i, /diagram generator/i, /dyslexia/i]],
  ];

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function domainKey(d) {
    const s = String(d || '').toLowerCase();
    if (s.includes('agri')) return 'agri';
    if (s.includes('space') || s.includes('aero')) return 'space';
    if (s.includes('energy') || s.includes('power')) return 'energy';
    if (s.includes('water') || s.includes('sanit')) return 'water';
    if (s.includes('green') || s.includes('clean') || s.includes('climate')) return 'green';
    if (s.includes('health') || s.includes('bio') || s.includes('med')) return 'health';
    if (s.includes('mobil') || s.includes('transp') || s.includes('auto')) return 'mobility';
    if (s.includes('disaster') || s.includes('resilien')) return 'disaster';
    if (s.includes('educ') || s.includes('learn')) return 'edu';
    if (s.includes('fintech') || s.includes('civic') || s.includes('econ')) return 'fintech';
    if (s.includes('cyber') || s.includes('defen') || s.includes('secur')) return 'cyber';
    return 'generic';
  }

  function normalizeProblem(input) {
    if (!input) return { domain: '', title: '', id: '', code: '', summary: '', required_skills: [] };
    if (typeof input === 'string') return { domain: input, title: input, id: '', code: '', summary: '', required_skills: [] };
    return input;
  }

  function pickSpec(problemOrDomain) {
    const p = normalizeProblem(problemOrDomain);
    const dKey = domainKey(p.domain || p.title);
    const title = String(p.title || '');
    const body = `${p.summary || ''} ${p.sample_solution_direction || ''} ${p.context || ''}`;
    const skills = Array.isArray(p.required_skills) ? p.required_skills.join(' ') : String(p.required_skills || '');
    const seedKey = `${p.id || ''}|${p.code || ''}|${title}|${skills}|${p.domain || ''}`;
    const hash = fnv1a(seedKey || 'buildersframe-default');

    let bestKey = null;
    let bestScore = 0;

    if (title || body || skills) {
      const pool = DOMAIN_POOLS[dKey] || DOMAIN_POOLS.generic;
      for (const [key, patterns] of RULES) {
        let score = 0;
        for (const rx of patterns) {
          if (rx.test(title)) score += 6;
          else if (rx.test(body)) score += 3;
          else if (rx.test(skills)) score += 2;
        }
        if (score > 0 && pool.includes(key)) score += 1.5;
        if (score > bestScore) {
          bestScore = score;
          bestKey = key;
        }
      }
    }

    if (!bestKey || bestScore < 2.5) {
      const pool = DOMAIN_POOLS[dKey] || DOMAIN_POOLS.generic;
      const isBareDomain = !p.id && !p.code && (!p.title || p.title === p.domain);
      bestKey = isBareDomain ? pool[0] : pool[hash % pool.length];
    }

    const finish = FINISHES[hash % FINISHES.length];
    const accent = ACCENTS[(hash >>> 4) % ACCENTS.length];
    const secAccent = ACCENTS[((hash >>> 4) + 1) % ACCENTS.length];

    const skillText = `${skills} ${title} ${body}`.toLowerCase();
    const modules = [];
    if (/lora|ble|nrf|esp32|iot|sensor|rf|antenna|mesh|modbus/.test(skillText)) modules.push('rf_whip');
    if (/solar|pv|energy|battery|off-grid|trickle/.test(skillText)) modules.push('solar_wing');
    if (/opencv|yolo|camera|lidar|optics|vision|mediapipe|imaging/.test(skillText)) modules.push('optics_puck');
    if (/crypto|web3|blockchain|zero-trust|cipher|auth|provenance/.test(skillText)) modules.push('crypto_ring');
    if (!modules.length) modules.push((hash & 1) ? 'rf_whip' : 'optics_puck');

    const arrayCount = 2 + ((hash >>> 8) % 3);
    const tiltBias = (((hash >>> 11) % 7) - 3) * 0.04;
    const meta = ARCHETYPES[bestKey] || ARCHETYPES.ar_stem_workbench;

    return {
      archetype: bestKey,
      label: meta.label,
      grounded: meta.grounded,
      domain: p.domain || 'Engineering',
      variantLabel: `${finish.label} · ${accent.name}`,
      hash,
      variant: {
        finishKey: finish.key,
        chassisColor: finish.color,
        metalness: finish.metalness,
        roughness: finish.roughness,
        clearcoat: finish.clearcoat,
        accentHex: accent.hex,
        secondaryHex: secAccent.hex,
        arrayCount,
        tiltBias,
        modules,
      },
    };
  }

  function pick(domainOrProblem) {
    return pickSpec(domainOrProblem).archetype;
  }

  // ── Cached Procedural 256x256 Canvas PBR Texture Library ──────────────────────────────
  function makeCanvasTex(drawFn, repeat = 1) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    if (!c || typeof c.getContext !== 'function') return null;
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    drawFn(ctx, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 4;
    return tex;
  }

  function createTextureLibrary() {
    const list = [];
    const track = t => { if (t) list.push(t); return t; };

    // 1. Brushed Aerospace Metal (micro-streaks for bump/roughness)
    const brushed = track(makeCanvasTex((ctx, S) => {
      ctx.fillStyle = '#888';
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 420; i++) {
        const y = (i * 19) % S;
        const v = 105 + ((i * 37) % 85);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 53) % S, y, 48 + (i % 90), 1);
      }
    }, 2));

    // 2. Carbon-Fiber Weave (diagonal 2x2 twill)
    const carbon = track(makeCanvasTex((ctx, S) => {
      ctx.fillStyle = '#141921';
      ctx.fillRect(0, 0, S, S);
      const step = 16;
      for (let y = 0; y < S; y += step) {
        for (let x = 0; x < S; x += step) {
          const odd = ((x / step + y / step) & 1) === 0;
          ctx.fillStyle = odd ? '#232c38' : '#10141b';
          ctx.fillRect(x, y, step - 1, step - 1);
          ctx.fillStyle = odd ? '#2f3b4a' : '#18202a';
          ctx.fillRect(x + 2, y + 2, step - 5, 4);
        }
      }
    }, 3));
    if (carbon) carbon.colorSpace = THREE.SRGBColorSpace;

    // 3. Photovoltaic Solar Cell Grid (cobalt silicon wafers + silver busbars)
    const solar = track(makeCanvasTex((ctx, S) => {
      ctx.fillStyle = '#0c2354';
      ctx.fillRect(0, 0, S, S);
      const cell = 64;
      for (let y = 0; y < S; y += cell) {
        for (let x = 0; x < S; x += cell) {
          const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
          g.addColorStop(0, '#123378');
          g.addColorStop(1, '#1a4a9e');
          ctx.fillStyle = g;
          ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);
          ctx.fillStyle = 'rgba(205,225,250,0.55)';
          ctx.fillRect(x + cell * 0.3, y + 3, 2, cell - 6);
          ctx.fillRect(x + cell * 0.7, y + 3, 2, cell - 6);
          ctx.fillStyle = 'rgba(170,205,245,0.18)';
          for (let f = 10; f < cell - 6; f += 8) ctx.fillRect(x + 4, y + f, cell - 8, 1);
        }
      }
    }, 2));
    if (solar) solar.colorSpace = THREE.SRGBColorSpace;

    // 4. PCB Circuit Mask (Moonstone-teal solder mask + Vanilla Gold traces & QFP pads)
    const pcb = track(makeCanvasTex((ctx, S) => {
      ctx.fillStyle = '#0b4452';
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = '#ffebaf';
      ctx.lineWidth = 2;
      for (let i = 16; i < S; i += 24) {
        ctx.beginPath();
        ctx.moveTo(8, i);
        ctx.lineTo(88 + (i % 64), i);
        ctx.lineTo(112 + (i % 64), i + 12);
        ctx.lineTo(244, i + 12);
        ctx.stroke();
      }
      ctx.fillStyle = '#18242c';
      ctx.fillRect(96, 96, 64, 64);
      ctx.fillStyle = '#e2b857';
      for (let k = 100; k < 158; k += 8) {
        ctx.fillRect(k, 90, 4, 6);
        ctx.fillRect(k, 160, 4, 6);
      }
    }, 1));
    if (pcb) pcb.colorSpace = THREE.SRGBColorSpace;

    // 5. Radial Coated Optics Glass (multilayer anti-reflective sheen)
    const optics = track(makeCanvasTex((ctx, S) => {
      const g = ctx.createRadialGradient(S * 0.45, S * 0.42, 8, S * 0.5, S * 0.5, S * 0.52);
      g.addColorStop(0, '#7cc5d6');
      g.addColorStop(0.35, '#254d70');
      g.addColorStop(0.68, '#4e2d6e');
      g.addColorStop(1, '#0b1422');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = 'rgba(255,235,175,0.28)';
      ctx.lineWidth = 2;
      [42, 74, 102].forEach(r => {
        ctx.beginPath();
        ctx.arc(S / 2, S / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      });
    }, 1));
    if (optics) optics.colorSpace = THREE.SRGBColorSpace;

    return {
      brushed, carbon, solar, pcb, optics,
      dispose() { list.forEach(t => t.dispose()); },
    };
  }

  // ── Shared PBR Material & Precision Geometry Helpers ────────────────────────────────
  function makeMats(spec, tex) {
    const v = spec.variant;
    const std = (c, m = 0.5, r = 0.4, o = {}) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...o });
    const phys = (c, m = 0.5, r = 0.3, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, metalness: m, roughness: r, ...o });
    const glow = (c, ei = 1.65) => new THREE.MeshStandardMaterial({ color: 0x0b1218, emissive: c, emissiveIntensity: ei, roughness: 0.28 });

    const metalBump = tex && tex.brushed ? { bumpMap: tex.brushed, bumpScale: 0.012, roughnessMap: tex.brushed } : {};
    const carbonOpt = tex && tex.carbon ? { map: tex.carbon, bumpMap: tex.carbon, bumpScale: 0.015 } : {};
    const solarOpt  = tex && tex.solar  ? { map: tex.solar } : {};
    const pcbOpt    = tex && tex.pcb    ? { map: tex.pcb } : {};
    const optOpt    = tex && tex.optics ? { map: tex.optics } : {};

    return {
      chassis: phys(v.chassisColor, v.metalness, v.roughness, { clearcoat: v.clearcoat, clearcoatRoughness: 0.14, ...metalBump }),
      carbon:  phys(0x28303b, 0.42, 0.38, { clearcoat: 0.35, ...carbonOpt }),
      dark:    std(0x141a22, 0.50, 0.50),
      steel:   std(0xc8d4e0, 0.92, 0.24, metalBump),
      white:   phys(0xedf2f7, 0.20, 0.26, { clearcoat: 0.55 }),
      gold:    std(0xffe099, 0.94, 0.22, metalBump),
      copper:  std(0xc97b42, 0.90, 0.25, metalBump),
      moon:    phys(0x4c9db0, 0.72, 0.26, { clearcoat: 0.5 }),
      solar:   phys(0xffffff, 0.72, 0.20, { clearcoat: 0.85, ...solarOpt }),
      pcb:     std(0xffffff, 0.35, 0.36, pcbOpt),
      optics:  phys(0xffffff, 0.22, 0.08, { clearcoat: 1.0, transparent: true, opacity: 0.88, ...optOpt }),
      foliage: std(0x47a85c, 0.02, 0.74),
      soil:    std(0x523b2a, 0.0, 0.92),
      water:   phys(0x46b3ff, 0.05, 0.08, { transmission: 0.76, ior: 1.33, thickness: 0.8, transparent: true, opacity: 0.9 }),
      glass:   phys(0xa8d4ff, 0.05, 0.06, { transmission: 0.72, ior: 1.48, thickness: 0.35, transparent: true, opacity: 0.42 }),
      smoke:   phys(0x0d1522, 0.85, 0.08, { clearcoat: 1.0, transparent: true, opacity: 0.88 }),
      accent:  glow(v.accentHex, 1.75),
      accent2: glow(v.secondaryHex, 1.45),
      warn:    glow(0xff5252, 1.7),
      std, phys, glow,
    };
  }

  function add(parent, geo, mat, pos, rot) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  }

  function tube(parent, pts, radius, mat, segs = 28) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    return add(parent, new THREE.TubeGeometry(curve, segs, radius, 10, false), mat);
  }

  function latheCone(parent, r0, r1, h, mat, pos, rot, curvePow = 0.65) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push(new THREE.Vector2(r0 + (r1 - r0) * Math.pow(t, curvePow), (t - 0.5) * h));
    }
    return add(parent, new THREE.LatheGeometry(pts, 28), mat, pos, rot);
  }

  function bevelBox(w, h, d, bevel = 0.04) {
    const hw = Math.max(0.02, w / 2 - bevel), hh = Math.max(0.02, h / 2 - bevel);
    const sh = new THREE.Shape();
    sh.moveTo(-hw, -hh); sh.lineTo(hw, -hh); sh.lineTo(hw, hh); sh.lineTo(-hw, hh); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.02, d - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
    g.center();
    return g;
  }

  function iBeamGeo(len, h, w) {
    const sh = new THREE.Shape(), tf = h * 0.16, tw = w * 0.14;
    sh.moveTo(-w / 2, -h / 2); sh.lineTo(w / 2, -h / 2); sh.lineTo(w / 2, -h / 2 + tf);
    sh.lineTo(tw, -h / 2 + tf); sh.lineTo(tw, h / 2 - tf); sh.lineTo(w / 2, h / 2 - tf);
    sh.lineTo(w / 2, h / 2); sh.lineTo(-w / 2, h / 2); sh.lineTo(-w / 2, h / 2 - tf);
    sh.lineTo(-tw, h / 2 - tf); sh.lineTo(-tw, -h / 2 + tf); sh.lineTo(-w / 2, -h / 2 + tf);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
    g.center();
    g.rotateY(Math.PI / 2);
    return g;
  }

  function airfoilBladeGeo(len, chord) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.bezierCurveTo(chord * 0.2, len * 0.35, chord * 0.55, len * 0.72, chord * 0.18, len);
    sh.lineTo(-chord * 0.08, len);
    sh.bezierCurveTo(-chord * 0.25, len * 0.65, -chord * 0.32, len * 0.25, 0, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
    g.translate(0, 0, -0.012);
    return g;
  }

  function cropRosette(parent, pos, mat, scale = 1) {
    const g = new THREE.Group();
    g.position.set(...pos);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      add(g, new THREE.SphereGeometry(0.085 * scale, 10, 8), mat, [Math.cos(ang) * 0.09 * scale, 0.08 * scale, Math.sin(ang) * 0.09 * scale], [Math.sin(ang) * 0.55, 0, -Math.cos(ang) * 0.55]).scale.set(1.3, 0.35, 0.75);
    }
    parent.add(g);
    return g;
  }

  function lensPod(parent, matBody, matOptics, matGlow, radius, depth, pos, rot) {
    const g = new THREE.Group();
    if (pos) g.position.set(...pos);
    if (rot) g.rotation.set(...rot);
    add(g, new THREE.CylinderGeometry(radius, radius * 1.08, depth, 24), matBody, [0, 0, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.TorusGeometry(radius * 0.88, radius * 0.08, 10, 28), matGlow, [0, 0, depth * 0.48]);
    add(g, new THREE.SphereGeometry(radius * 0.76, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), matOptics, [0, 0, depth * 0.30], [Math.PI / 2, 0, 0]);
    parent.add(g);
    return g;
  }

  function rotorAssembly(parent, pos, bladeSpan, mats) {
    const hub = new THREE.Group();
    hub.position.set(...pos);
    add(hub, new THREE.CylinderGeometry(0.13, 0.16, 0.14, 18), mats.carbon);
    add(hub, new THREE.CylinderGeometry(0.06, 0.10, 0.08, 14), mats.steel, [0, 0.10, 0]);
    const spin = new THREE.Group();
    spin.position.y = 0.11;
    add(spin, new THREE.BoxGeometry(bladeSpan, 0.015, 0.085), mats.carbon);
    add(spin, new THREE.BoxGeometry(0.085, 0.015, bladeSpan), mats.carbon);
    add(spin, new THREE.TorusGeometry(bladeSpan * 0.52, 0.016, 8, 36), mats.accent, [0, 0, 0], [Math.PI / 2, 0, 0]);
    hub.add(spin);
    parent.add(hub);
    return spin;
  }

  function finStack(parent, count, w, h, d, gap, mat, pos) {
    const g = new THREE.Group();
    if (pos) g.position.set(...pos);
    const start = -((count - 1) * gap) / 2;
    for (let i = 0; i < count; i++) {
      add(g, new THREE.BoxGeometry(w, h, d), mat, [start + i * gap, 0, 0]);
    }
    parent.add(g);
    return g;
  }

  // ── 42 Distinct PBR Engineering Assemblies ──────────────────────────────────────────
  const BUILDERS = {
    thermal_agri_drone(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CapsuleGeometry(0.36, 0.85, 8, 20), m.carbon, [0, 0.55, 0], [Math.PI / 2, 0, 0]);
      add(g, bevelBox(0.56, 0.14, 0.72, 0.03), m.chassis, [0, 0.78, 0]);
      add(g, new THREE.CylinderGeometry(0.28, 0.24, 0.52, 20), m.glass, [0, 0.14, -0.05]);
      add(g, new THREE.CylinderGeometry(0.24, 0.20, 0.34, 18), m.water, [0, 0.07, -0.05]);
      const gimbal = lensPod(g, m.dark, m.optics, m.accent, 0.22, 0.28, [0, 0.18, 0.52], [0.35, 0, 0]);
      const rotors = [];
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sx, sz]) => {
        tube(g, [[sx * 0.28, 0.55, sz * 0.25], [sx * 1.15, 0.72, sz * 1.05]], 0.055, m.carbon, 8);
        rotors.push(rotorAssembly(g, [sx * 1.15, 0.76, sz * 1.05], 1.15, m));
        latheCone(g, 0.025, 0.065, 0.14, m.copper, [sx * 0.85, 0.25, sz * 0.75], [Math.PI, 0, 0]);
      });
      const rows = spec.variant.arrayCount;
      for (let r = -1; r <= 1; r++) {
        add(g, new THREE.BoxGeometry(3.4, 0.08, 0.22), m.soil, [0, -1.05, r * 0.7]);
        for (let k = -rows; k <= rows; k++) cropRosette(g, [k * 0.42, -0.98, r * 0.7], m.foliage, 1.15);
      }
      g.userData.anim = t => {
        rotors.forEach((r, i) => { r.rotation.y = t * 28 * (i % 2 ? 1 : -1); });
        gimbal.rotation.y = Math.sin(t * 1.2) * 0.35;
        g.position.y = Math.sin(t * 1.7) * 0.07;
      };
      return g;
    },

    lora_soil_tower(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(1.15, 1.18, 0.45, 32), m.soil, [0, -0.95, 0]);
      add(g, new THREE.CylinderGeometry(1.16, 1.16, 0.14, 32), m.std(0x3a2a1d, 0, 0.92), [0, -0.68, 0]);
      add(g, new THREE.CylinderGeometry(1.16, 1.16, 0.10, 32), m.foliage, [0, -0.58, 0]);
      const probes = spec.variant.arrayCount;
      for (let i = 0; i < probes; i++) {
        const ang = (i / probes) * Math.PI * 2 + 0.4;
        const px = Math.cos(ang) * 0.62, pz = Math.sin(ang) * 0.62;
        add(g, new THREE.CylinderGeometry(0.04, 0.03, 1.05, 12), m.steel, [px, -0.68, pz]);
        add(g, new THREE.TorusGeometry(0.07, 0.018, 8, 18), m.accent, [px, -0.45, pz], [Math.PI / 2, 0, 0]);
        cropRosette(g, [px * 0.5, -0.52, pz * 0.5], m.foliage, 0.9);
      }
      add(g, new THREE.CylinderGeometry(0.08, 0.11, 2.3, 18), m.steel, [0, 0.55, 0]);
      add(g, bevelBox(0.58, 0.70, 0.42, 0.04), m.chassis, [0, 0.65, 0.16]);
      add(g, new THREE.BoxGeometry(0.42, 0.46, 0.04), m.pcb, [0, 0.65, 0.37]);
      add(g, new THREE.BoxGeometry(0.95, 0.06, 0.72), m.solar, [0, 1.72, 0.08], [0.32, 0, 0]);
      add(g, new THREE.CylinderGeometry(0.02, 0.03, 0.85, 10), m.carbon, [0.35, 1.45, -0.1]);
      const beacon = add(g, new THREE.SphereGeometry(0.06, 12, 10), m.accent, [0.35, 1.90, -0.1]);
      const wave = add(g, new THREE.TorusGeometry(0.45, 0.018, 8, 48), m.accent2, [0.35, 1.90, -0.1], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        const p = (t * 0.7) % 1;
        wave.scale.setScalar(0.4 + p * 1.8);
        wave.material.emissiveIntensity = (1 - p) * 1.8;
        beacon.material.emissiveIntensity = 1.2 + Math.sin(t * 4) * 0.6;
      };
      return g;
    },

    solar_drip_valve(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.24, 0.24, 2.8, 24), m.dark, [0, -0.35, 0], [0, 0, Math.PI / 2]);
      for (const sx of [-1.25, 1.25]) add(g, new THREE.CylinderGeometry(0.38, 0.38, 0.14, 24), m.steel, [sx, -0.35, 0], [0, 0, Math.PI / 2]);
      add(g, new THREE.CylinderGeometry(0.38, 0.38, 0.55, 24), m.copper, [0, -0.35, 0]);
      add(g, bevelBox(0.68, 0.62, 0.62, 0.04), m.chassis, [0, 0.28, 0]);
      add(g, new THREE.CylinderGeometry(0.22, 0.22, 0.12, 24), m.steel, [-0.55, 0.05, 0.25], [Math.PI / 2, 0, 0]);
      add(g, new THREE.CylinderGeometry(0.18, 0.18, 0.03, 24), m.optics, [-0.55, 0.05, 0.32], [Math.PI / 2, 0, 0]);
      add(g, new THREE.CylinderGeometry(0.06, 0.08, 0.55, 14), m.steel, [0, 0.82, 0]);
      add(g, new THREE.BoxGeometry(1.35, 0.06, 0.92), m.solar, [0, 1.15, 0], [0.42, 0, 0]);
      const drops = [];
      for (let i = 0; i < spec.variant.arrayCount; i++) {
        const x = -0.8 + i * (1.6 / Math.max(1, spec.variant.arrayCount - 1));
        tube(g, [[x, -0.55, 0.18], [x, -0.78, 0.26]], 0.032, m.copper, 8);
        drops.push(add(g, new THREE.SphereGeometry(0.065, 12, 10), m.water, [x, -0.95, 0.26]));
      }
      g.userData.anim = t => {
        drops.forEach((d, i) => {
          const ph = (t * 0.9 + i * 0.33) % 1;
          d.position.y = -0.85 - ph * 0.55;
          d.scale.setScalar(0.6 + (1 - ph) * 0.5);
        });
      };
      return g;
    },

    cold_chain_pod(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(2.1, 1.25, 1.4, 0.06), m.white, [0, -0.25, 0]);
      add(g, bevelBox(2.18, 0.18, 1.48, 0.04), m.chassis, [0, 0.42, 0], [-0.28, 0, 0]);
      finStack(g, 5, 0.04, 0.72, 0.95, 0.16, m.steel, [-0.55, -0.12, 0]);
      const vials = spec.variant.arrayCount + 1;
      for (let i = 0; i < vials; i++) {
        const vx = 0.15 + (i % 2) * 0.34, vz = -0.28 + Math.floor(i / 2) * 0.36;
        add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.52, 16), m.glass, [vx, -0.1, vz]);
        add(g, new THREE.CylinderGeometry(0.08, 0.08, 0.32, 14), m.accent2, [vx, -0.16, vz]);
        add(g, new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16), m.gold, [vx, 0.18, vz]);
      }
      add(g, new THREE.CylinderGeometry(0.32, 0.32, 0.12, 24), m.chassis, [0, -0.22, 0.74], [Math.PI / 2, 0, 0]);
      add(g, new THREE.BoxGeometry(0.45, 0.25, 0.03), m.pcb, [-0.62, -0.22, 0.72]);
      const ring = add(g, new THREE.TorusGeometry(0.24, 0.025, 10, 32), m.accent, [0, -0.22, 0.81]);
      if (spec.variant.modules.includes('solar_wing')) add(g, new THREE.BoxGeometry(1.7, 0.04, 1.0), m.solar, [0, 0.56, -0.05], [-0.28, 0, 0]);
      g.userData.anim = t => { ring.material.emissiveIntensity = 1.1 + Math.sin(t * 3.2) * 0.7; };
      return g;
    },

    wind_turbine(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.9, 1.08, 0.24, 32), m.dark, [0, -1.45, 0]);
      add(g, new THREE.CylinderGeometry(0.11, 0.23, 2.75, 24), m.white, [0, 0, 0]);
      add(g, bevelBox(0.48, 0.38, 0.94, 0.06), m.chassis, [0, 1.42, 0.08]);
      add(g, new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), m.steel, [0, 1.75, -0.22]);
      latheCone(g, 0.01, 0.20, 0.42, m.white, [0, 1.42, 0.68], [Math.PI / 2, 0, 0], 0.55);
      const rotor = new THREE.Group();
      rotor.position.set(0, 1.42, 0.70);
      const bladeGeo = airfoilBladeGeo(1.42, 0.16);
      for (let i = 0; i < 3; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI * 2) / 3;
        const bl = new THREE.Mesh(bladeGeo, m.white);
        bl.rotation.y = 0.22;
        arm.add(bl);
        add(arm, new THREE.BoxGeometry(0.05, 0.20, 0.04), m.accent, [0, 1.32, 0]);
        rotor.add(arm);
      }
      g.add(rotor);
      add(g, new THREE.TorusGeometry(1.1, 0.025, 8, 48), m.accent2, [0, -1.33, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => { rotor.rotation.z = -t * 1.45; };
      return g;
    },

    solar_tracker(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.75, 0.9, 0.22, 24), m.dark, [0, -1.15, 0]);
      add(g, new THREE.CylinderGeometry(0.16, 0.22, 1.4, 20), m.steel, [0, -0.35, 0]);
      add(g, new THREE.CylinderGeometry(0.28, 0.28, 0.22, 20), m.gold, [0, 0.38, 0]);
      const head = new THREE.Group();
      head.position.set(0, 0.58, 0);
      add(head, bevelBox(2.6, 0.09, 1.75, 0.02), m.chassis);
      add(head, new THREE.BoxGeometry(2.46, 0.05, 1.62), m.solar, [0, 0.04, 0]);
      add(head, new THREE.BoxGeometry(0.32, 0.16, 0.26), m.dark, [0, -0.14, 0]);
      add(head, new THREE.SphereGeometry(0.06, 12, 10), m.accent, [1.15, 0.09, 0.7]);
      g.add(head);
      g.userData.anim = t => {
        head.rotation.x = 0.42 + Math.sin(t * 0.7) * 0.16;
        head.rotation.y = Math.sin(t * 0.45) * 0.35;
      };
      return g;
    },

    microgrid_inverter(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(1.75, 2.25, 1.05, 0.05), m.dark, [0, 0, 0]);
      const packs = spec.variant.arrayCount;
      for (let i = 0; i < packs; i++) {
        const y = -0.78 + i * 0.38;
        add(g, bevelBox(1.56, 0.28, 0.96, 0.03), m.chassis, [0, y, 0.07]);
        add(g, new THREE.BoxGeometry(0.45, 0.045, 0.04), m.accent, [-0.4, y, 0.56]);
        add(g, new THREE.BoxGeometry(0.22, 0.045, 0.04), m.accent2, [0.45, y, 0.56]);
      }
      add(g, bevelBox(1.62, 0.62, 1.02, 0.04), m.white, [0, 0.76, 0.06]);
      finStack(g, 8, 0.035, 0.45, 0.22, 0.15, m.steel, [0, 0.76, -0.45]);
      tube(g, [[0.92, -0.8, 0.2], [1.05, 0, 0.2], [0.92, 0.8, 0.2]], 0.045, m.copper, 16);
      tube(g, [[0.92, -0.8, -0.15], [1.05, 0, -0.15], [0.92, 0.8, -0.15]], 0.045, m.carbon, 16);
      const led = add(g, new THREE.BoxGeometry(0.65, 0.12, 0.04), m.accent, [0, 0.78, 0.58]);
      g.userData.anim = t => { led.material.emissiveIntensity = 1.2 + Math.sin(t * 2.5) * 0.5; };
      return g;
    },

    hydro_turbine(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.18, 0.34, 1.1, 20), m.dark, [0, -1.0, 0]);
      add(g, new THREE.CylinderGeometry(0.95, 1.05, 0.18, 32), m.steel, [0, -1.5, 0]);
      latheCone(g, 1.02, 1.26, 1.15, m.chassis, [0, 0.25, 0], [Math.PI / 2, 0, 0], 0.8);
      add(g, new THREE.TorusGeometry(1.12, 0.07, 14, 42), m.steel, [0, 0.25, 0.56]);
      add(g, new THREE.CapsuleGeometry(0.24, 0.85, 8, 18), m.copper, [0, 0.25, 0], [Math.PI / 2, 0, 0]);
      const runner = new THREE.Group();
      runner.position.set(0, 0.25, 0.2);
      const bladeGeo = airfoilBladeGeo(0.76, 0.22);
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Group();
        b.rotation.z = (i * Math.PI * 2) / 5;
        const bl = new THREE.Mesh(bladeGeo, m.steel);
        bl.rotation.set(0.2, 0.45, 0);
        b.add(bl);
        runner.add(b);
      }
      g.add(runner);
      const flowRing = add(g, new THREE.TorusGeometry(0.82, 0.025, 8, 42), m.accent2, [0, 0.25, -0.7]);
      g.userData.anim = t => {
        runner.rotation.z = t * 2.6;
        const p = (t * 0.8) % 1;
        flowRing.position.z = 0.7 - p * 1.6;
        flowRing.material.emissiveIntensity = Math.sin(p * Math.PI) * 1.8;
      };
      return g;
    },

    smart_streetlamp(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.42, 0.52, 0.22, 16), m.dark, [0, -1.45, 0]);
      add(g, new THREE.CylinderGeometry(0.08, 0.14, 2.75, 16), m.chassis, [-0.3, -0.05, 0]);
      add(g, new THREE.CylinderGeometry(0.18, 0.18, 0.65, 20), m.solar, [-0.3, 0.35, 0]);
      add(g, bevelBox(0.32, 0.38, 0.28, 0.03), m.white, [-0.08, -0.25, 0]);
      lensPod(g, m.dark, m.optics, m.accent2, 0.09, 0.12, [0.08, -0.25, 0.12]);
      tube(g, [[-0.3, 1.25, 0], [0.05, 1.52, 0], [0.78, 1.48, 0]], 0.055, m.chassis, 16);
      add(g, bevelBox(0.68, 0.12, 0.38, 0.03), m.dark, [0.85, 1.46, 0]);
      const ledPanel = add(g, new THREE.BoxGeometry(0.54, 0.04, 0.28), m.accent, [0.85, 1.39, 0]);
      const beam = add(g, new THREE.ConeGeometry(0.85, 1.9, 24, 1, true), m.phys(spec.variant.accentHex, 0, 0.2, { transparent: true, opacity: 0.12, side: THREE.DoubleSide }), [0.85, 0.44, 0]);
      g.userData.anim = t => {
        ledPanel.material.emissiveIntensity = 1.2 + Math.sin(t * 2.0) * 0.35;
        beam.material.opacity = 0.08 + Math.sin(t * 2.0) * 0.03;
      };
      return g;
    },

    ev_shuttle(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.BoxGeometry(3.6, 0.06, 1.8), m.dark, [0, -0.78, 0]);
      add(g, new THREE.RingGeometry(0.45, 0.58, 28), m.accent2, [0, -0.74, 0], [-Math.PI / 2, 0, 0]);
      add(g, bevelBox(2.75, 0.52, 1.25, 0.09), m.chassis, [0, -0.28, 0]);
      add(g, bevelBox(2.35, 0.68, 1.12, 0.08), m.smoke, [0, 0.32, 0]);
      add(g, bevelBox(2.42, 0.08, 1.18, 0.03), m.white, [0, 0.70, 0]);
      add(g, new THREE.BoxGeometry(0.06, 0.09, 0.98), m.accent, [1.39, -0.22, 0]);
      add(g, new THREE.BoxGeometry(0.06, 0.09, 0.98), m.warn, [-1.39, -0.22, 0]);
      const lidar = add(g, new THREE.CylinderGeometry(0.18, 0.20, 0.16, 20), m.carbon, [0.4, 0.82, 0]);
      add(lidar, new THREE.TorusGeometry(0.19, 0.02, 8, 24), m.accent, [0, 0, 0], [Math.PI / 2, 0, 0]);
      const wheels = [];
      [[0.92, 0.64], [-0.92, 0.64], [0.92, -0.64], [-0.92, -0.64]].forEach(([wx, wz]) => {
        const w = new THREE.Group();
        w.position.set(wx, -0.52, wz);
        add(w, new THREE.CylinderGeometry(0.27, 0.27, 0.18, 24), m.carbon, [0, 0, 0], [Math.PI / 2, 0, 0]);
        add(w, new THREE.CylinderGeometry(0.15, 0.15, 0.20, 14), m.steel, [0, 0, 0], [Math.PI / 2, 0, 0]);
        g.add(w);
        wheels.push(w);
      });
      g.userData.anim = t => {
        wheels.forEach(w => { w.rotation.z = -t * 5.2; });
        lidar.rotation.y = t * 6.0;
      };
      return g;
    },

    rail_crawler(spec, m) {
      const g = new THREE.Group();
      for (let x = -1.5; x <= 1.51; x += 0.6) add(g, new THREE.BoxGeometry(0.24, 0.12, 1.75), m.dark, [x, -0.82, 0]);
      const railGeo = iBeamGeo(3.4, 0.18, 0.14);
      for (const rz of [-0.58, 0.58]) add(g, railGeo, m.steel, [0, -0.68, rz]);
      const bogie = new THREE.Group();
      add(bogie, bevelBox(1.55, 0.36, 1.32, 0.05), m.chassis, [0, -0.22, 0]);
      add(bogie, bevelBox(0.95, 0.28, 0.85, 0.04), m.gold, [0, 0.10, 0]);
      const wheels = [];
      [[0.55, 0.58], [-0.55, 0.58], [0.55, -0.58], [-0.55, -0.58]].forEach(([wx, wz]) => {
        wheels.push(add(bogie, new THREE.CylinderGeometry(0.18, 0.18, 0.10, 20), m.copper, [wx, -0.45, wz], [Math.PI / 2, 0, 0]));
      });
      for (const rz of [-0.58, 0.58]) add(bogie, new THREE.CylinderGeometry(0.10, 0.10, 0.22, 16), m.accent2, [0, -0.52, rz]);
      const scanBar = add(bogie, new THREE.BoxGeometry(0.04, 0.04, 1.24), m.accent, [0, -0.59, 0]);
      add(bogie, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 10), m.steel, [-0.35, 0.45, 0]);
      g.add(bogie);
      g.userData.anim = t => {
        const dx = Math.sin(t * 1.1) * 0.55;
        bogie.position.x = dx;
        scanBar.material.emissiveIntensity = 1.4 + Math.sin(t * 10) * 0.5;
        wheels.forEach(w => { w.rotation.z = -dx * 5; });
      };
      return g;
    },

    lidar_gantry(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.BoxGeometry(3.6, 0.12, 2.2), m.dark, [0, -1.15, 0]);
      add(g, new THREE.BoxGeometry(3.4, 0.02, 0.08), m.gold, [0, -1.08, 0]);
      for (const sx of [-1.45, 1.45]) add(g, new THREE.BoxGeometry(0.18, 2.2, 0.22), m.steel, [sx, -0.05, 0]);
      add(g, bevelBox(3.25, 0.24, 0.34, 0.04), m.chassis, [0, 1.02, 0]);
      const lidars = [];
      for (let i = 0; i < spec.variant.arrayCount; i++) {
        const px = -0.85 + i * (1.7 / Math.max(1, spec.variant.arrayCount - 1));
        lensPod(g, m.carbon, m.optics, m.accent2, 0.14, 0.22, [px, 0.85, 0.22], [0.45, 0, 0]);
        const puck = add(g, new THREE.CylinderGeometry(0.16, 0.18, 0.16, 20), m.carbon, [px, 1.22, 0]);
        add(puck, new THREE.TorusGeometry(0.17, 0.02, 8, 24), m.accent, [0, 0, 0], [Math.PI / 2, 0, 0]);
        lidars.push(puck);
      }
      const fan = add(g, new THREE.ConeGeometry(1.15, 1.9, 28, 1, true), m.phys(spec.variant.accentHex, 0, 0.2, { transparent: true, opacity: 0.11, side: THREE.DoubleSide }), [0, -0.1, 0]);
      g.userData.anim = t => {
        lidars.forEach((l, i) => { l.rotation.y = t * (5 + i); });
        fan.rotation.y = t * 0.8;
      };
      return g;
    },

    medical_drone(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CapsuleGeometry(0.32, 1.15, 8, 20), m.white, [0, 0.45, 0], [Math.PI / 2, 0, 0]);
      add(g, bevelBox(2.6, 0.07, 0.48, 0.02), m.white, [0, 0.55, 0]);
      add(g, new THREE.BoxGeometry(0.35, 0.04, 0.12), m.warn, [0, 0.78, 0.1]);
      add(g, new THREE.BoxGeometry(0.12, 0.04, 0.35), m.warn, [0, 0.78, 0.1]);
      add(g, bevelBox(0.64, 0.46, 0.88, 0.04), m.chassis, [0, -0.05, 0]);
      add(g, new THREE.TorusGeometry(0.14, 0.025, 8, 24), m.accent, [0, -0.05, 0.45]);
      for (const sx of [-0.45, 0.45]) tube(g, [[sx, -0.45, -0.7], [sx, -0.45, 0.7]], 0.03, m.carbon, 10);
      const rotors = [];
      [[1.15, 0.65], [-1.15, 0.65], [1.15, -0.65], [-1.15, -0.65]].forEach(([rx, rz]) => {
        add(g, new THREE.CylinderGeometry(0.035, 0.035, 1.35, 10), m.carbon, [rx, 0.55, 0], [Math.PI / 2, 0, 0]);
        rotors.push(rotorAssembly(g, [rx, 0.65, rz], 0.95, m));
      });
      g.userData.anim = t => {
        rotors.forEach((r, i) => { r.rotation.y = t * 30 * (i % 2 ? 1 : -1); });
        g.position.y = Math.sin(t * 1.8) * 0.08;
      };
      return g;
    },

    wearable_ecg_patch(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(1.45, 1.45, 1.8, 32, 1, true, -0.9, 1.8), m.glass, [0, -0.8, 0], [0, 0, Math.PI / 2]);
      add(g, bevelBox(1.85, 0.14, 1.05, 0.05), m.white, [0, 0.35, 0]);
      add(g, bevelBox(0.95, 0.18, 0.68, 0.04), m.chassis, [0, 0.46, 0]);
      add(g, new THREE.BoxGeometry(0.78, 0.04, 0.52), m.pcb, [0, 0.56, 0]);
      for (const sx of [-0.68, 0.68]) add(g, new THREE.CylinderGeometry(0.18, 0.18, 0.08, 24), m.gold, [sx, 0.25, 0]);
      const ppg = add(g, new THREE.CylinderGeometry(0.14, 0.14, 0.08, 20), m.accent, [0, 0.24, 0.22]);
      const wavePts = [];
      for (let i = 0; i <= 32; i++) {
        const u = (i / 32) * 2 - 1;
        const spike = Math.abs(u) < 0.18 ? Math.sin(u * 26) * 0.55 : Math.sin(u * 6) * 0.08;
        wavePts.push([u * 1.25, 0.92 + spike, 0]);
      }
      const trace = tube(g, wavePts, 0.025, m.accent2, 48);
      g.userData.anim = t => {
        ppg.material.emissiveIntensity = 1.1 + Math.abs(Math.sin(t * 3.4)) * 1.1;
        trace.position.y = Math.sin(t * 2.2) * 0.04;
      };
      return g;
    },

    microfluidic_chip(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(2.6, 0.14, 1.65, 0.04), m.chassis, [0, -0.25, 0]);
      add(g, new THREE.BoxGeometry(2.25, 0.16, 1.32), m.glass, [0, -0.09, 0]);
      add(g, new THREE.BoxGeometry(0.8, 0.04, 0.95), m.pcb, [-0.65, -0.17, 0]);
      const chPts = [];
      for (let i = 0; i <= 24; i++) {
        const x = -0.85 + (i / 24) * 1.7;
        const z = ((i % 4) < 2 ? -0.32 : 0.32) * Math.sin((i / 24) * Math.PI);
        chPts.push([x, -0.05, z]);
      }
      tube(g, chPts, 0.028, m.accent2, 40);
      for (let i = 0; i < spec.variant.arrayCount; i++) {
        const x = -0.7 + i * (1.4 / Math.max(1, spec.variant.arrayCount - 1));
        add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.22, 18), m.copper, [x, 0.06, -0.46]);
      }
      add(g, new THREE.BoxGeometry(0.32, 0.85, 0.32), m.carbon, [-0.95, 0.25, 0]);
      add(g, bevelBox(1.4, 0.22, 0.56, 0.04), m.chassis, [-0.25, 0.65, 0]);
      const laser = add(g, new THREE.CylinderGeometry(0.05, 0.14, 0.58, 18), m.accent, [0.15, 0.28, 0]);
      g.userData.anim = t => { laser.material.emissiveIntensity = 1.2 + Math.sin(t * 4.5) * 0.7; };
      return g;
    },

    bionic_hand(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.42, 0.34, 1.15, 24), m.carbon, [0, -0.95, 0]);
      add(g, new THREE.TorusGeometry(0.44, 0.05, 10, 28), m.accent, [0, -0.52, 0], [Math.PI / 2, 0, 0]);
      add(g, bevelBox(0.95, 0.85, 0.28, 0.06), m.white, [0, 0.05, 0]);
      add(g, new THREE.CylinderGeometry(0.16, 0.16, 0.30, 16), m.steel, [0, -0.32, 0], [Math.PI / 2, 0, 0]);
      const joints = [];
      [-0.36, -0.12, 0.12, 0.36].forEach((fx, i) => {
        const len = i === 1 || i === 2 ? 0.52 : 0.44;
        const base = new THREE.Group();
        base.position.set(fx, 0.48, 0);
        add(base, new THREE.CylinderGeometry(0.065, 0.075, len, 12), m.chassis, [0, len * 0.5, 0]);
        add(base, new THREE.SphereGeometry(0.075, 12, 10), m.steel, [0, len, 0]);
        const tip = new THREE.Group();
        tip.position.set(0, len, 0);
        add(tip, new THREE.CylinderGeometry(0.052, 0.062, len * 0.72, 12), m.white, [0, len * 0.36, 0]);
        add(tip, new THREE.SphereGeometry(0.055, 10, 8), m.accent2, [0, len * 0.72, 0]);
        base.add(tip);
        g.add(base);
        joints.push({ base, tip, i });
      });
      const thumb = new THREE.Group();
      thumb.position.set(0.52, -0.1, 0.08);
      thumb.rotation.z = -0.75;
      add(thumb, new THREE.CylinderGeometry(0.075, 0.085, 0.48, 12), m.chassis, [0, 0.24, 0]);
      g.add(thumb);
      g.userData.anim = t => {
        joints.forEach(({ base, tip, i }) => {
          const flex = (Math.sin(t * 1.6 - i * 0.25) + 1) * 0.38;
          base.rotation.x = flex;
          tip.rotation.x = flex * 1.1;
        });
        thumb.rotation.x = (Math.sin(t * 1.6) + 1) * 0.3;
      };
      return g;
    },

    portable_ultrasound(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(1.95, 1.35, 0.16, 0.04), m.chassis, [-0.35, 0.1, -0.25], [-0.22, 0.18, 0]);
      add(g, new THREE.BoxGeometry(1.72, 1.08, 0.04), m.dark, [-0.34, 0.12, -0.16], [-0.22, 0.18, 0]);
      const screenWave = add(g, new THREE.ConeGeometry(0.45, 0.72, 20, 1, true), m.accent2, [-0.34, 0.14, -0.12], [Math.PI - 0.22, 0.18, 0]);
      const probe = new THREE.Group();
      probe.position.set(0.95, -0.05, 0.38);
      probe.rotation.set(0.2, -0.35, -0.25);
      add(probe, new THREE.CapsuleGeometry(0.18, 0.65, 8, 18), m.white, [0, 0, 0]);
      add(probe, bevelBox(0.48, 0.18, 0.22, 0.03), m.carbon, [0, 0.45, 0]);
      add(probe, new THREE.BoxGeometry(0.44, 0.06, 0.18), m.optics, [0, 0.55, 0]);
      g.add(probe);
      tube(g, [[-0.25, -0.52, -0.15], [0.35, -0.82, 0.22], [0.85, -0.45, 0.34]], 0.035, m.carbon, 20);
      g.userData.anim = t => {
        screenWave.material.emissiveIntensity = 1.2 + Math.sin(t * 3.5) * 0.5;
        probe.rotation.z = -0.25 + Math.sin(t * 1.4) * 0.08;
      };
      return g;
    },

    ro_membrane_stack(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(2.6, 0.16, 1.55, 0.04), m.dark, [0, -0.95, 0]);
      const vessels = Math.min(3, spec.variant.arrayCount);
      for (let i = 0; i < vessels; i++) {
        const y = -0.45 + i * 0.56;
        add(g, new THREE.CylinderGeometry(0.24, 0.24, 2.2, 24, 1, true, 0, Math.PI * 1.45), m.white, [0, y, 0], [0, 0, Math.PI / 2]);
        add(g, new THREE.CylinderGeometry(0.19, 0.19, 1.85, 20), m.moon, [0, y, 0], [0, 0, Math.PI / 2]);
        add(g, new THREE.CylinderGeometry(0.06, 0.06, 2.35, 14), m.accent2, [0, y, 0], [0, 0, Math.PI / 2]);
        add(g, new THREE.CylinderGeometry(0.26, 0.26, 0.10, 20), m.steel, [-1.1, y, 0], [0, 0, Math.PI / 2]);
        add(g, new THREE.CylinderGeometry(0.26, 0.26, 0.10, 20), m.steel, [1.1, y, 0], [0, 0, Math.PI / 2]);
      }
      add(g, new THREE.CylinderGeometry(0.25, 0.25, 0.65, 20), m.chassis, [-0.85, -0.68, 0.45], [0, 0, Math.PI / 2]);
      tube(g, [[-0.85, -0.42, 0.45], [-1.15, 0.05, 0.25], [-1.15, 0.15, 0]], 0.045, m.copper, 16);
      const flow = add(g, new THREE.TorusGeometry(0.28, 0.025, 8, 28), m.accent, [1.22, -0.45, 0], [0, Math.PI / 2, 0]);
      g.userData.anim = t => { flow.material.emissiveIntensity = 1.1 + Math.sin(t * 4) * 0.6; };
      return g;
    },

    usv_buoy(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(1.7, 1.7, 0.06, 36), m.water, [0, -0.42, 0]);
      for (const sx of [-0.62, 0.62]) add(g, new THREE.CapsuleGeometry(0.18, 1.55, 8, 16), m.gold, [sx, -0.35, 0], [Math.PI / 2, 0, 0]);
      add(g, bevelBox(1.45, 0.12, 1.25, 0.03), m.chassis, [0, -0.08, 0]);
      add(g, new THREE.BoxGeometry(1.25, 0.05, 1.05), m.solar, [0, 0.02, 0]);
      add(g, new THREE.CylinderGeometry(0.045, 0.06, 1.05, 14), m.steel, [0, 0.55, -0.25]);
      const strobe = add(g, new THREE.SphereGeometry(0.08, 14, 10), m.accent, [0, 1.12, -0.25]);
      add(g, new THREE.CylinderGeometry(0.09, 0.08, 0.85, 16), m.steel, [0, -0.78, 0.2]);
      add(g, new THREE.SphereGeometry(0.08, 12, 10), m.accent2, [0, -1.22, 0.2]);
      g.userData.anim = t => {
        g.position.y = Math.sin(t * 1.8) * 0.06;
        g.rotation.z = Math.sin(t * 1.4) * 0.05;
        strobe.material.emissiveIntensity = 1.0 + Math.max(0, Math.sin(t * 4.5)) * 1.2;
      };
      return g;
    },

    water_condenser(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.75, 0.82, 0.24, 28), m.dark, [0, -1.22, 0]);
      add(g, new THREE.CylinderGeometry(0.55, 0.62, 0.78, 28), m.glass, [0, -0.72, 0]);
      add(g, new THREE.CylinderGeometry(0.50, 0.56, 0.46, 28), m.water, [0, -0.84, 0]);
      add(g, new THREE.CylinderGeometry(0.86, 0.86, 1.15, 28, 1, true, 0.3, Math.PI * 1.55), m.chassis, [0, 0.35, 0]);
      finStack(g, 7, 0.035, 0.88, 0.72, 0.14, m.copper, [0, 0.35, 0]);
      const fan = rotorAssembly(g, [0, 0.96, 0], 1.15, m);
      const drop = add(g, new THREE.SphereGeometry(0.065, 12, 10), m.water, [0, -0.25, 0]);
      g.userData.anim = t => {
        fan.rotation.y = t * 14;
        drop.position.y = -0.15 - ((t * 0.85) % 1) * 0.5;
      };
      return g;
    },

    flood_radar_mast(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(1.5, 1.5, 0.08, 36), m.water, [0, -1.15, 0]);
      add(g, new THREE.BoxGeometry(0.16, 1.35, 0.06), m.white, [-0.55, -0.52, 0.25]);
      add(g, new THREE.CylinderGeometry(0.08, 0.11, 2.5, 16), m.steel, [-0.35, 0.1, 0]);
      add(g, bevelBox(0.45, 0.55, 0.35, 0.03), m.chassis, [-0.35, 0.35, 0.2]);
      add(g, new THREE.BoxGeometry(0.95, 0.05, 0.65), m.solar, [-0.35, 1.35, 0], [0.35, 0, 0]);
      add(g, new THREE.BoxGeometry(1.05, 0.09, 0.12), m.steel, [0.18, 0.98, 0]);
      latheCone(g, 0.06, 0.24, 0.32, m.copper, [0.65, 0.78, 0], [Math.PI, 0, 0], 0.55);
      const ping = add(g, new THREE.TorusGeometry(0.32, 0.022, 8, 32), m.accent, [0.65, 0.45, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        const p = (t * 1.1) % 1;
        ping.position.y = 0.55 - p * 1.55;
        ping.scale.setScalar(0.5 + p * 1.5);
        ping.material.emissiveIntensity = (1 - p) * 1.8;
      };
      return g;
    },

    tsunami_buoy(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.95, 0.65, 0.26, 28), m.gold, [0, 0.55, 0]);
      add(g, new THREE.CylinderGeometry(0.14, 0.14, 0.68, 16), m.chassis, [0, 0.95, 0]);
      const beacon = add(g, new THREE.SphereGeometry(0.09, 14, 10), m.warn, [0, 1.34, 0]);
      tube(g, [[0, 0.4, 0], [0.08, -0.25, 0.05], [-0.04, -0.85, -0.04], [0, -1.25, 0]], 0.03, m.steel, 18);
      add(g, bevelBox(1.15, 0.22, 0.95, 0.04), m.dark, [0, -1.35, 0]);
      add(g, new THREE.CylinderGeometry(0.24, 0.24, 0.45, 20), m.chassis, [0, -1.12, 0]);
      const sonar = add(g, new THREE.TorusGeometry(0.52, 0.02, 8, 36), m.accent2, [0, -0.75, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        const p = (t * 0.8) % 1;
        sonar.position.y = -1.0 + p * 1.4;
        sonar.scale.setScalar(0.5 + p * 1.4);
        sonar.material.emissiveIntensity = (1 - p) * 1.8;
        beacon.material.emissiveIntensity = 1.0 + Math.max(0, Math.sin(t * 5)) * 1.3;
      };
      return g;
    },

    sar_hexacopter(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.52, 0.42, 0.26, 6), m.carbon, [0, 0.35, 0]);
      add(g, new THREE.CylinderGeometry(0.38, 0.38, 0.08, 6), m.chassis, [0, 0.50, 0]);
      const rotors = [];
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI * 2) / 6;
        const rx = Math.cos(ang) * 1.25, rz = Math.sin(ang) * 1.25;
        tube(g, [[Math.cos(ang) * 0.42, 0.35, Math.sin(ang) * 0.42], [rx, 0.48, rz]], 0.045, m.carbon, 6);
        rotors.push(rotorAssembly(g, [rx, 0.54, rz], 0.85, m));
      }
      const turret = lensPod(g, m.dark, m.optics, m.warn, 0.22, 0.28, [0, 0.04, 0.35], [0.42, 0, 0]);
      lensPod(g, m.chassis, m.optics, m.accent, 0.16, 0.22, [0, -0.04, -0.25], [0.75, 0, 0]);
      g.userData.anim = t => {
        rotors.forEach((r, i) => { r.rotation.y = t * 32 * (i % 2 ? 1 : -1); });
        turret.rotation.y = Math.sin(t * 1.1) * 0.55;
        g.position.y = Math.sin(t * 1.6) * 0.07;
      };
      return g;
    },

    cubesat_observer(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(0.88, 0.88, 1.38, 0.04), m.gold, [0, 0, 0]);
      add(g, bevelBox(0.94, 0.94, 0.14, 0.02), m.chassis, [0, 0, 0.62]);
      add(g, bevelBox(0.94, 0.94, 0.14, 0.02), m.chassis, [0, 0, -0.62]);
      lensPod(g, m.carbon, m.optics, m.accent2, 0.34, 0.42, [0, 0, 0.86]);
      for (const sx of [-1, 1]) {
        add(g, new THREE.BoxGeometry(0.18, 0.06, 0.16), m.steel, [sx * 0.54, 0, 0]);
        add(g, new THREE.BoxGeometry(1.75, 0.04, 0.86), m.solar, [sx * 1.48, 0, 0]);
      }
      latheCone(g, 0.04, 0.32, 0.22, m.white, [0, 0.62, -0.15], [Math.PI, 0, 0], 0.5);
      add(g, new THREE.SphereGeometry(0.06, 10, 8), m.accent, [0, 0.48, 0.52]);
      g.userData.anim = t => { g.rotation.y = t * 0.38; g.rotation.x = 0.25 + Math.sin(t * 0.6) * 0.08; };
      return g;
    },

    hsm_vault(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(1.95, 1.45, 1.55, 0.08), m.chassis, [0, -0.1, 0]);
      finStack(g, 7, 0.045, 1.25, 1.45, 0.25, m.steel, [0, -0.1, 0]);
      add(g, new THREE.BoxGeometry(1.3, 0.9, 0.04), m.pcb, [0, -0.1, -0.78]);
      const core = add(g, new THREE.OctahedronGeometry(0.42, 0), m.accent, [0, 0.05, 0.82]);
      const shield = add(g, new THREE.TorusGeometry(0.62, 0.045, 12, 36), m.gold, [0, 0.05, 0.82]);
      const ring2 = add(g, new THREE.TorusGeometry(1.38, 0.025, 8, 64), m.accent2, [0, -0.1, 0], [Math.PI / 2.4, 0, 0]);
      g.userData.anim = t => {
        core.rotation.y = t * 1.1;
        core.rotation.x = t * 0.7;
        shield.rotation.z = -t * 0.5;
        ring2.rotation.z = t * 0.6;
      };
      return g;
    },

    packet_ids_prism(spec, m) {
      const g = new THREE.Group();
      const prism = add(g, new THREE.OctahedronGeometry(0.78, 0), m.glass, [0, 0, 0]);
      add(prism, new THREE.OctahedronGeometry(0.36, 0), m.accent2, [0, 0, 0]);
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const rg = new THREE.Group();
        rg.rotation.set(i * 0.9 + 0.4, i * 0.6, 0.3);
        add(rg, new THREE.TorusGeometry(1.25 + i * 0.22, 0.022, 8, 56), m.steel);
        add(rg, new THREE.SphereGeometry(0.085, 12, 10), i === 2 ? m.warn : m.accent, [1.25 + i * 0.22, 0, 0]);
        g.add(rg);
        rings.push({ rg, i });
      }
      g.userData.anim = t => {
        prism.rotation.y = t * 0.55;
        rings.forEach(({ rg, i }) => { rg.rotation.z = t * (1.2 + i * 0.35) * (i % 2 ? -1 : 1); });
      };
      return g;
    },

    audio_spectrogram_rig(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(2.6, 0.14, 1.65, 0.04), m.dark, [0, -0.92, 0]);
      add(g, new THREE.BoxGeometry(1.1, 0.04, 1.1), m.pcb, [0.4, -0.84, 0]);
      add(g, new THREE.CylinderGeometry(0.14, 0.18, 0.52, 18), m.chassis, [-0.85, -0.58, 0.35]);
      add(g, new THREE.SphereGeometry(0.16, 18, 14), m.steel, [-0.85, -0.24, 0.35]);
      const bars = [];
      for (let ix = 0; ix < 6; ix++) {
        for (let iz = 0; iz < 4; iz++) {
          const b = add(g, new THREE.BoxGeometry(0.16, 0.6, 0.16), (ix + iz) % 2 ? m.accent : m.accent2, [-0.35 + ix * 0.28, -0.55, -0.42 + iz * 0.28]);
          bars.push({ b, ix, iz });
        }
      }
      const scanner = add(g, new THREE.BoxGeometry(0.03, 1.1, 1.35), m.warn, [0.3, -0.25, 0]);
      g.userData.anim = t => {
        bars.forEach(({ b, ix, iz }) => {
          const h = 0.25 + Math.abs(Math.sin(t * 3.2 + ix * 0.7 + iz * 0.9)) * 0.85;
          b.scale.y = h;
          b.position.y = -0.85 + h * 0.3;
        });
        scanner.position.x = 0.35 + Math.sin(t * 1.4) * 0.75;
      };
      return g;
    },

    braille_ereader(spec, m) {
      const g = new THREE.Group();
      const slate = new THREE.Group();
      slate.rotation.x = -0.35;
      add(slate, bevelBox(2.45, 0.16, 1.65, 0.05), m.chassis, [0, 0, 0]);
      add(slate, new THREE.BoxGeometry(2.05, 0.04, 1.05), m.dark, [0, 0.09, -0.1]);
      const pins = [];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 10; c++) {
          const pin = add(slate, new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), m.accent2, [-0.85 + c * 0.19, 0.13, -0.42 + r * 0.22]);
          pins.push({ pin, r, c });
        }
      }
      for (const sx of [-0.65, 0, 0.65]) add(slate, bevelBox(0.38, 0.06, 0.18, 0.015), m.steel, [sx, 0.10, 0.62]);
      g.add(slate);
      g.userData.anim = t => {
        pins.forEach(({ pin, r, c }) => {
          pin.position.y = 0.11 + (Math.sin(t * 2.6 + c * 0.6 + r * 1.1) > 0 ? 0.05 : 0.0);
        });
      };
      return g;
    },

    ar_stem_workbench(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(2.65, 0.16, 1.85, 0.04), m.chassis, [0, -0.78, 0]);
      add(g, new THREE.BoxGeometry(0.95, 0.08, 0.72), m.pcb, [-0.55, -0.65, 0.2]);
      add(g, new THREE.BoxGeometry(0.26, 0.12, 0.26), m.dark, [-0.55, -0.56, 0.2]);
      add(g, bevelBox(0.72, 0.54, 0.45, 0.04), m.white, [0.75, -0.44, -0.35]);
      add(g, new THREE.BoxGeometry(0.54, 0.34, 0.04), m.accent2, [0.75, -0.42, -0.11]);
      const holo = new THREE.Group();
      holo.position.set(0, 0.35, 0);
      add(holo, new THREE.IcosahedronGeometry(0.34, 0), m.accent);
      const r1 = add(holo, new THREE.TorusGeometry(0.75, 0.025, 8, 48), m.accent2, [0, 0, 0], [0.9, 0.4, 0]);
      const r2 = add(holo, new THREE.TorusGeometry(0.75, 0.025, 8, 48), m.accent, [0, 0, 0], [-0.9, -0.4, 0.5]);
      g.add(holo);
      g.userData.anim = t => {
        holo.position.y = 0.35 + Math.sin(t * 1.8) * 0.08;
        r1.rotation.z = t * 1.1;
        r2.rotation.z = -t * 1.3;
      };
      return g;
    },

    sign_flex_glove(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(1.05, 0.28, 0.92, 0.06), m.carbon, [0, -0.25, 0]);
      add(g, bevelBox(0.88, 0.32, 0.52, 0.05), m.chassis, [0, -0.32, -0.78]);
      add(g, new THREE.BoxGeometry(0.45, 0.04, 0.34), m.pcb, [0, -0.14, -0.78]);
      const strips = [];
      [-0.36, -0.12, 0.12, 0.36].forEach((fx, i) => {
        const fg = new THREE.Group();
        fg.position.set(fx, -0.15, 0.45);
        add(fg, new THREE.CapsuleGeometry(0.08, 0.72, 6, 12), m.white, [0, 0, 0.42], [Math.PI / 2, 0, 0]);
        add(fg, new THREE.BoxGeometry(0.055, 0.04, 0.85), m.accent2, [0, 0.11, 0.42]);
        g.add(fg);
        strips.push({ fg, i });
      });
      add(g, new THREE.CapsuleGeometry(0.085, 0.48, 6, 12), m.white, [0.68, -0.24, 0.22], [Math.PI / 2, 0, -0.65]);
      g.userData.anim = t => {
        strips.forEach(({ fg, i }) => { fg.rotation.x = Math.max(0, Math.sin(t * 2.0 + i * 0.55)) * 0.65; });
      };
      return g;
    },

    ocean_skimmer(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(1.85, 1.85, 0.06, 36), m.water, [0, -0.45, 0]);
      for (const sx of [-0.72, 0.72]) add(g, new THREE.CapsuleGeometry(0.20, 1.85, 8, 16), m.gold, [sx, -0.32, 0], [Math.PI / 2, 0, 0]);
      add(g, new THREE.BoxGeometry(0.95, 0.12, 1.35), m.dark, [0, -0.08, 0.32], [-0.42, 0, 0]);
      add(g, bevelBox(1.05, 0.52, 0.88, 0.04), m.chassis, [0, 0.06, -0.58]);
      add(g, new THREE.BoxGeometry(1.55, 0.06, 1.65), m.solar, [0, 0.75, -0.15]);
      for (const sx of [-0.68, 0.68]) for (const sz of [-0.75, 0.45]) add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.85, 10), m.steel, [sx, 0.3, sz]);
      const slats = [];
      for (let i = 0; i < 4; i++) slats.push(add(g, new THREE.BoxGeometry(0.88, 0.05, 0.06), m.accent, [0, 0, 0], [-0.42, 0, 0]));
      g.userData.anim = t => {
        slats.forEach((s, i) => {
          const u = ((t * 0.6 + i * 0.25) % 1) - 0.5;
          s.position.set(0, -0.02 - u * 0.48, 0.32 + u * 1.05);
        });
        g.position.y = Math.sin(t * 1.6) * 0.05;
      };
      return g;
    },

    aeroponic_tower(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.88, 0.94, 0.45, 28), m.chassis, [0, -1.05, 0]);
      add(g, new THREE.CylinderGeometry(0.32, 0.36, 2.2, 24), m.white, [0, 0.2, 0]);
      const tiers = spec.variant.arrayCount + 1;
      for (let t = 0; t < tiers; t++) {
        const y = -0.55 + t * 0.45;
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + t * 0.45;
          const px = Math.cos(ang) * 0.38, pz = Math.sin(ang) * 0.38;
          add(g, new THREE.CylinderGeometry(0.11, 0.08, 0.22, 14), m.dark, [px, y, pz], [Math.sin(ang) * 0.55, 0, -Math.cos(ang) * 0.55]);
          cropRosette(g, [px * 1.32, y + 0.08, pz * 1.32], m.foliage, 1.0);
        }
      }
      const halo = add(g, new THREE.TorusGeometry(0.82, 0.045, 12, 48), m.accent, [0, 1.35, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        g.rotation.y = t * 0.28;
        halo.material.emissiveIntensity = 1.3 + Math.sin(t * 2.2) * 0.4;
      };
      return g;
    },

    waste_sorting_arm(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(2.9, 0.16, 0.85, 0.03), m.dark, [0, -0.82, 0.65]);
      add(g, new THREE.CylinderGeometry(0.34, 0.42, 0.35, 24), m.steel, [0, -0.75, -0.45]);
      const waist = new THREE.Group();
      waist.position.set(0, -0.52, -0.45);
      add(waist, new THREE.CylinderGeometry(0.24, 0.28, 0.35, 20), m.gold);
      const shoulder = new THREE.Group();
      shoulder.position.set(0, 0.18, 0);
      add(shoulder, bevelBox(0.22, 1.05, 0.22, 0.03), m.chassis, [0, 0.52, 0]);
      const elbow = new THREE.Group();
      elbow.position.set(0, 1.02, 0);
      add(elbow, new THREE.SphereGeometry(0.14, 16, 12), m.steel);
      add(elbow, bevelBox(0.16, 0.88, 0.16, 0.02), m.white, [0, 0.44, 0]);
      add(elbow, new THREE.BoxGeometry(0.32, 0.08, 0.22), m.accent2, [0, 0.90, 0]);
      shoulder.add(elbow);
      waist.add(shoulder);
      g.add(waist);
      lensPod(g, m.chassis, m.optics, m.accent, 0.16, 0.24, [0.95, 0.22, 0.65], [Math.PI / 2, 0, 0]);
      add(g, new THREE.CylinderGeometry(0.05, 0.28, 0.85, 18), m.phys(spec.variant.accentHex, 0, 0.2, { transparent: true, opacity: 0.18 }), [0.95, -0.25, 0.65]);
      g.userData.anim = t => {
        waist.rotation.y = Math.sin(t * 0.9) * 0.85;
        shoulder.rotation.x = 0.55 + Math.sin(t * 1.4) * 0.25;
        elbow.rotation.x = 1.15 - Math.sin(t * 1.4) * 0.35;
      };
      return g;
    },

    biogas_digester(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(1.12, 1.15, 1.05, 32, 1, true, 0.35, Math.PI * 1.55), m.chassis, [0, -0.45, 0]);
      add(g, new THREE.CylinderGeometry(1.02, 1.02, 0.55, 28), m.soil, [0, -0.68, 0]);
      const dome = add(g, new THREE.SphereGeometry(1.10, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), m.white, [0, 0.06, 0]);
      const mixer = new THREE.Group();
      mixer.position.set(0, -0.45, 0);
      add(mixer, new THREE.CylinderGeometry(0.05, 0.05, 1.1, 12), m.steel);
      add(mixer, new THREE.BoxGeometry(1.45, 0.16, 0.05), m.copper, [0, -0.25, 0]);
      g.add(mixer);
      add(g, new THREE.CylinderGeometry(0.18, 0.24, 0.85, 16), m.steel, [-1.32, -0.15, 0], [0, 0, -0.35]);
      add(g, new THREE.CylinderGeometry(0.24, 0.24, 1.35, 20), m.copper, [1.45, -0.3, 0]);
      tube(g, [[0.85, 0.35, 0], [1.18, 0.45, 0], [1.45, 0.35, 0]], 0.04, m.steel, 12);
      add(g, new THREE.SphereGeometry(0.08, 12, 10), m.accent, [1.45, 0.45, 0]);
      g.userData.anim = t => {
        mixer.rotation.y = t * 1.4;
        dome.scale.y = 0.92 + Math.sin(t * 1.5) * 0.06;
      };
      return g;
    },

    fintech_fraud_core(spec, m) {
      const g = new THREE.Group();
      const core = add(g, new THREE.IcosahedronGeometry(0.48, 1), m.chassis, [0, 0, 0]);
      add(core, new THREE.TorusGeometry(0.75, 0.03, 10, 42), m.accent2, [0, 0, 0], [Math.PI / 2, 0, 0]);
      const nodes = [];
      const count = 8 + spec.variant.arrayCount;
      for (let i = 0; i < count; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const r = 1.25;
        const pos = [r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)];
        const flagged = i === 0 || i === 3;
        const n = add(g, new THREE.SphereGeometry(flagged ? 0.14 : 0.10, 16, 12), flagged ? m.warn : m.accent, pos);
        tube(g, [[0, 0, 0], pos], 0.015, flagged ? m.warn : m.steel, 6);
        nodes.push({ n, flagged });
      }
      g.userData.anim = t => {
        g.rotation.y = t * 0.42;
        nodes.forEach(({ n, flagged }) => { if (flagged) n.scale.setScalar(1.0 + Math.sin(t * 5) * 0.22); });
      };
      return g;
    },

    warehouse_amr(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.BoxGeometry(3.2, 0.06, 2.6), m.dark, [0, -0.78, 0]);
      add(g, bevelBox(1.75, 0.36, 1.35, 0.06), m.chassis, [0, -0.45, 0]);
      add(g, new THREE.BoxGeometry(1.80, 0.05, 1.40), m.accent, [0, -0.34, 0]);
      const deck = add(g, bevelBox(1.45, 0.12, 1.15, 0.03), m.gold, [0, 0.05, 0]);
      add(g, bevelBox(0.95, 0.48, 0.85, 0.04), m.white, [0, 0.36, 0]);
      const lidar = add(g, new THREE.CylinderGeometry(0.16, 0.18, 0.18, 20), m.carbon, [0.72, -0.18, 0]);
      add(lidar, new THREE.TorusGeometry(0.17, 0.02, 8, 24), m.accent2, [0, 0, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        lidar.rotation.y = t * 7.5;
        deck.position.y = 0.05 + Math.sin(t * 1.4) * 0.08;
      };
      return g;
    },

    pipeline_acoustic_node(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.CylinderGeometry(0.45, 0.45, 3.1, 32), m.steel, [0, -0.25, 0], [0, 0, Math.PI / 2]);
      for (const sx of [-1.42, 1.42]) add(g, new THREE.CylinderGeometry(0.62, 0.62, 0.14, 28), m.chassis, [sx, -0.25, 0], [0, 0, Math.PI / 2]);
      const clamps = spec.variant.arrayCount;
      for (let i = 0; i < clamps; i++) {
        const cx = -0.65 + i * (1.3 / Math.max(1, clamps - 1));
        add(g, new THREE.TorusGeometry(0.48, 0.06, 12, 32), m.copper, [cx, -0.25, 0], [0, Math.PI / 2, 0]);
        add(g, new THREE.CylinderGeometry(0.08, 0.08, 0.18, 14), m.accent2, [cx, 0.28, 0]);
      }
      add(g, bevelBox(0.75, 0.52, 0.45, 0.04), m.chassis, [0, 0.72, 0]);
      add(g, new THREE.BoxGeometry(0.54, 0.36, 0.04), m.pcb, [0, 0.72, 0.23]);
      add(g, new THREE.CylinderGeometry(0.02, 0.03, 0.65, 10), m.carbon, [0.28, 1.15, 0]);
      const pulse = add(g, new THREE.TorusGeometry(0.54, 0.025, 8, 36), m.accent, [0, -0.25, 0], [0, Math.PI / 2, 0]);
      g.userData.anim = t => {
        const p = (t * 1.3) % 1;
        pulse.position.x = -1.2 + p * 2.4;
        pulse.material.emissiveIntensity = Math.sin(p * Math.PI) * 1.9;
      };
      return g;
    },

    eeg_bci_headset(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.SphereGeometry(0.88, 28, 22), m.glass, [0, -0.08, 0]);
      add(g, new THREE.TorusGeometry(0.92, 0.065, 12, 42, Math.PI * 1.25), m.carbon, [0, 0.02, 0], [0, 0, -Math.PI * 0.12]);
      add(g, new THREE.TorusGeometry(0.92, 0.055, 12, 42, Math.PI), m.chassis, [0, 0.05, 0], [Math.PI / 2, 0, 0]);
      const electrodes = [];
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        electrodes.push(add(g, new THREE.CylinderGeometry(0.08, 0.08, 0.12, 14), m.gold, [Math.cos(ang) * 0.90, 0.18 + Math.sin(ang * 2) * 0.12, Math.sin(ang) * 0.90]));
      }
      const wave = add(g, new THREE.TorusGeometry(0.65, 0.024, 8, 48), m.accent, [0, 1.05, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        wave.position.y = 1.0 + Math.sin(t * 2.4) * 0.12;
        wave.scale.setScalar(0.85 + Math.sin(t * 2.4) * 0.22);
        electrodes.forEach((e, i) => { e.scale.y = 1 + Math.sin(t * 4 + i) * 0.15; });
      };
      return g;
    },

    smart_safety_helmet(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.SphereGeometry(0.95, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), m.gold, [0, -0.05, 0]);
      add(g, new THREE.CylinderGeometry(1.04, 1.08, 0.08, 28), m.carbon, [0, -0.14, 0.06]);
      add(g, new THREE.TorusGeometry(0.97, 0.045, 10, 32, Math.PI * 0.8), m.accent2, [0, -0.04, 0], [0, Math.PI / 2, 0.3]);
      add(g, new THREE.CylinderGeometry(0.92, 0.90, 0.44, 24, 1, true, -0.95, 1.9), m.smoke, [0, -0.35, 0.1]);
      const beacon = add(g, new THREE.BoxGeometry(0.32, 0.14, 0.12), m.accent, [0, 0.12, -0.96]);
      g.userData.anim = t => { beacon.material.emissiveIntensity = 1.1 + Math.sin(t * 4.2) * 0.7; };
      return g;
    },

    water_quality_analyzer(spec, m) {
      const g = new THREE.Group();
      add(g, bevelBox(1.55, 0.42, 2.15, 0.06), m.chassis, [0, -0.35, 0]);
      add(g, new THREE.BoxGeometry(1.22, 0.06, 0.85), m.dark, [0, -0.12, -0.45]);
      add(g, new THREE.BoxGeometry(1.12, 0.04, 0.72), m.pcb, [0, -0.09, -0.45]);
      add(g, new THREE.CylinderGeometry(0.28, 0.28, 0.36, 24), m.steel, [0, -0.04, 0.48]);
      add(g, new THREE.CylinderGeometry(0.18, 0.18, 0.58, 20), m.water, [0, 0.12, 0.48]);
      const laser = add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.95, 10), m.accent, [0, 0.12, 0.48], [0, 0, Math.PI / 2]);
      g.userData.anim = t => { laser.material.emissiveIntensity = 1.2 + Math.sin(t * 4.5) * 0.6; };
      return g;
    },

    pothole_dashcam_rig(spec, m) {
      const g = new THREE.Group();
      add(g, new THREE.BoxGeometry(3.1, 0.18, 1.85), m.dark, [0, -0.88, 0]);
      add(g, new THREE.TorusGeometry(0.45, 0.04, 10, 28), m.warn, [0.25, -0.78, 0], [Math.PI / 2, 0, 0]);
      add(g, bevelBox(1.25, 0.32, 0.42, 0.04), m.chassis, [0, 0.68, -0.25]);
      lensPod(g, m.carbon, m.optics, m.accent2, 0.14, 0.22, [-0.32, 0.68, 0.04], [0.45, 0, 0]);
      lensPod(g, m.carbon, m.optics, m.accent, 0.14, 0.22, [0.32, 0.68, 0.04], [0.45, 0, 0]);
      const scan = add(g, new THREE.ConeGeometry(0.95, 1.45, 24, 1, true), m.phys(spec.variant.accentHex, 0, 0.2, { transparent: true, opacity: 0.14, side: THREE.DoubleSide }), [0.15, -0.05, 0.15]);
      g.userData.anim = t => { scan.rotation.y = t * 1.4; };
      return g;
    },

    quantum_cryo_core(spec, m) {
      const g = new THREE.Group();
      const stages = [1.05, 0.85, 0.65, 0.45];
      stages.forEach((rad, i) => {
        const y = 0.92 - i * 0.56;
        add(g, new THREE.CylinderGeometry(rad, rad, 0.08, 32), m.gold, [0, y, 0]);
        if (i < stages.length - 1) {
          for (let k = 0; k < 4; k++) {
            const ang = (k * Math.PI) / 2 + i * 0.35;
            add(g, new THREE.CylinderGeometry(0.025, 0.025, 0.56, 10), m.copper, [Math.cos(ang) * (rad * 0.72), y - 0.28, Math.sin(ang) * (rad * 0.72)]);
          }
        }
      });
      const qpu = add(g, new THREE.OctahedronGeometry(0.26, 0), m.accent, [0, -1.08, 0]);
      const halo = add(g, new THREE.TorusGeometry(0.52, 0.022, 8, 40), m.accent2, [0, -1.08, 0], [Math.PI / 2, 0, 0]);
      g.userData.anim = t => {
        qpu.rotation.y = t * 1.4;
        halo.rotation.z = -t * 1.2;
      };
      return g;
    },
  };

  // ── Calibrated Moonstone (#4C9DB0) & Vanilla Gold (#FFEBAF) Plinth & Instrumentation ─
  function attachInstrumentation(group, spec, mats) {
    const v = spec.variant;
    if (spec.grounded) {
      const ring = add(group, new THREE.TorusGeometry(1.56, 0.022, 10, 64), mats.moon, [0, -1.52, 0], [Math.PI / 2, 0, 0]);
      add(group, new THREE.TorusGeometry(1.44, 0.012, 8, 64), mats.gold, [0, -1.53, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < v.arrayCount; i++) {
        const ang = (i / v.arrayCount) * Math.PI * 2 + 0.35;
        add(ring, new THREE.SphereGeometry(0.045, 10, 8), mats.accent, [Math.cos(ang) * 1.56, Math.sin(ang) * 1.56, 0]);
      }
    }
    if (v.modules.includes('rf_whip') && !['lora_soil_tower', 'pipeline_acoustic_node', 'usv_buoy'].includes(spec.archetype)) {
      add(group, new THREE.CylinderGeometry(0.016, 0.024, 0.55, 8), mats.steel, [1.28, -1.25, -0.75]);
      add(group, new THREE.SphereGeometry(0.04, 10, 8), mats.accent2, [1.28, -0.96, -0.75]);
    }
    if (v.modules.includes('crypto_ring')) {
      add(group, new THREE.TorusGeometry(0.24, 0.02, 8, 28), mats.gold, [-1.25, -1.32, 0.72], [Math.PI / 2, 0, 0]);
    }
  }

  function normalizeAssembly(group, spec) {
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 3.25 / maxDim;

    const wrapper = new THREE.Group();
    group.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    group.scale.setScalar(scale);
    wrapper.rotation.z = spec.variant.tiltBias * 0.45;
    wrapper.add(group);
    return wrapper;
  }

  // ── PMREM Studio Reflection Environment ─────────────────────────────────────────────
  function createStudioEnv(renderer) {
    const envScene = new THREE.Scene();
    const skyGeo = new THREE.SphereGeometry(20, 24, 12);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(vec3(0.02,0.06,0.09), vec3(0.28,0.48,0.62), smoothstep(-0.25, 1.0, h)), 1.0); }',
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const panels = [
      [8, 6, 6, 0xffebaf, 9],
      [-9, 3, 4, 0x7cc5d6, 6],
      [0, -8, -6, 0x4c9db0, 3.5],
    ];
    const tmpGeo = [], tmpMat = [];
    for (const [x, y, z, c, s] of panels) {
      const g = new THREE.BoxGeometry(s, s * 0.6, 0.3);
      const mt = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(4) });
      const m = new THREE.Mesh(g, mt);
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      envScene.add(m);
      tmpGeo.push(g);
      tmpMat.push(mt);
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const renderTarget = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    tmpGeo.forEach(g => g.dispose());
    tmpMat.forEach(m => m.dispose());

    return {
      texture: renderTarget.texture,
      dispose() { renderTarget.dispose(); },
    };
  }

  function safeModelUrl(u) {
    if (typeof u !== 'string') return '';
    const s = u.trim();
    if (!s || !/\.stl(\?[^#]*)?$/i.test(s)) return '';
    if (s.startsWith('/') && !s.startsWith('//')) return s;
    try {
      const origin = (typeof window !== 'undefined' && window.location && window.location.origin) || 'https://localhost';
      const parsed = new URL(s, origin);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
    } catch (_) {
      return '';
    }
  }

  function parseBinarySTL(buffer) {
    if (!buffer || buffer.byteLength < 84) return null;
    const dv = new DataView(buffer);
    const tris = dv.getUint32(80, true);
    if (!tris || tris > 600000 || buffer.byteLength < 84 + tris * 50) return null;
    const pos = new Float32Array(tris * 9);
    const norm = new Float32Array(tris * 9);
    let hasNorm = false;
    for (let i = 0; i < tris; i++) {
      const off = 84 + i * 50;
      const nx = dv.getFloat32(off, true), ny = dv.getFloat32(off + 4, true), nz = dv.getFloat32(off + 8, true);
      if (nx || ny || nz) hasNorm = true;
      for (let v = 0; v < 3; v++) {
        const vo = off + 12 + v * 12, dst = i * 9 + v * 3;
        pos[dst] = dv.getFloat32(vo, true);
        pos[dst + 1] = dv.getFloat32(vo + 4, true);
        pos[dst + 2] = dv.getFloat32(vo + 8, true);
        norm[dst] = nx; norm[dst + 1] = ny; norm[dst + 2] = nz;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (hasNorm) geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    else geo.computeVertexNormals();
    geo.center();
    geo.computeBoundingSphere();
    if (geo.boundingSphere && geo.boundingSphere.radius > 0) {
      const inv = 1 / geo.boundingSphere.radius;
      geo.scale(inv, inv, inv);
      geo.computeBoundingSphere();
    }
    return geo;
  }

  function disposeObject3D(root) {
    root.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of list) {
          for (const key of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'alphaMap', 'bumpMap']) {
            if (mat[key] && mat[key].dispose) mat[key].dispose();
          }
          mat.dispose();
        }
      }
    });
  }

  // ── Self-Contained Interactive Specimen Viewer ──────────────────────────────────────
  function mount(hostEl, problemOrDomain) {
    if (!hostEl) return { dispose() {}, label: 'Unavailable', archetype: 'generic' };
    const spec = pickSpec(problemOrDomain);
    hostEl.innerHTML = '';

    const cap = document.createElement('div');
    cap.className = 'model-caption';
    cap.textContent = `${spec.label} · ${spec.variantLabel}`;
    hostEl.appendChild(cap);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (_) {
      const fb = document.createElement('p');
      fb.className = 'muted';
      fb.style.padding = '20px';
      fb.textContent = `3D preview requires WebGL (${spec.label}).`;
      hostEl.appendChild(fb);
      return { dispose() { hostEl.innerHTML = ''; }, label: spec.label, archetype: spec.archetype };
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    hostEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
    let camDist = 6.6;
    let targetDist = 6.6;
    camera.position.set(0, 1.15, camDist);
    camera.lookAt(0, 0, 0);

    const studioEnv = createStudioEnv(renderer);
    scene.environment = studioEnv.texture;
    scene.add(new THREE.HemisphereLight(0x9ed8e6, 0x16120c, 0.48));
    const keyLight = new THREE.DirectionalLight(0xfff3d6, 2.25);
    keyLight.position.set(4.5, 5.5, 5.0);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x4c9db0, 1.85);
    rimLight.position.set(-5.0, 2.5, -4.5);
    scene.add(rimLight);
    const bounceLight = new THREE.DirectionalLight(0xffebaf, 0.60);
    bounceLight.position.set(0, -4.0, 3.0);
    scene.add(bounceLight);

    const texLib = createTextureLibrary();
    const mats = makeMats(spec, texLib);
    const builder = BUILDERS[spec.archetype] || BUILDERS.ar_stem_workbench;
    let rawAssembly = builder(spec, mats);
    attachInstrumentation(rawAssembly, spec, mats);
    let modelRoot = normalizeAssembly(rawAssembly, spec);

    const pivot = new THREE.Group();
    pivot.add(modelRoot);
    scene.add(pivot);

    const stlUrl = problemOrDomain && typeof problemOrDomain === 'object' ? safeModelUrl(problemOrDomain.model_url) : '';
    const abortCtrl = stlUrl && typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (stlUrl && typeof fetch === 'function') {
      fetch(stlUrl, abortCtrl ? { signal: abortCtrl.signal } : undefined)
        .then(res => (res.ok ? res.arrayBuffer() : null))
        .then(buf => {
          if (!alive || !buf) return;
          const stlGeo = parseBinarySTL(buf);
          if (!stlGeo) return;
          const stlMat = new THREE.MeshPhysicalMaterial({
            color: spec.variant.chassisColor,
            metalness: Math.max(0.75, spec.variant.metalness),
            roughness: 0.24,
            clearcoat: 0.55,
            bumpMap: texLib.brushed || null,
            bumpScale: 0.012,
          });
          const stlMesh = new THREE.Mesh(stlGeo, stlMat);
          stlMesh.scale.setScalar(1.55);
          stlMesh.rotation.x = -Math.PI / 2;
          const stlGroup = new THREE.Group();
          stlGroup.add(stlMesh);
          pivot.remove(modelRoot);
          disposeObject3D(modelRoot);
          rawAssembly = stlGroup;
          modelRoot = stlGroup;
          pivot.add(modelRoot);
          cap.textContent = `${spec.label} · CAD STL`;
          if (isReduced()) renderOnce();
        })
        .catch(() => {});
    }

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.5, 48),
      new THREE.MeshBasicMaterial({ color: 0x4c9db0, transparent: true, opacity: 0.075 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.78;
    scene.add(floor);

    let drag = false;
    let lastX = 0, lastY = 0;
    let rotY = 0.42, rotX = 0.14;
    let velY = 0.004, velX = 0;
    let alive = true, raf = 0;
    const t0 = performance.now();

    const isReduced = () =>
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      (document.body && document.body.classList.contains('calm'));

    const renderOnce = () => {
      pivot.rotation.y = rotY;
      pivot.rotation.x = rotX;
      camera.position.set(0, 1.15 * (camDist / 6.6), camDist);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };

    const onDown = e => {
      drag = true;
      lastX = e.clientX;
      lastY = e.clientY;
      try { hostEl.setPointerCapture(e.pointerId); } catch (_) {}
    };
    const onUp = () => { drag = false; };
    const onMove = e => {
      if (!drag) return;
      velY = (e.clientX - lastX) * 0.009;
      velX = (e.clientY - lastY) * 0.006;
      rotY += velY;
      rotX = Math.max(-0.85, Math.min(0.95, rotX + velX));
      lastX = e.clientX;
      lastY = e.clientY;
      if (isReduced()) renderOnce();
    };
    const onWheel = e => {
      e.preventDefault();
      targetDist = Math.max(3.8, Math.min(11.8, targetDist + e.deltaY * 0.0055));
      if (isReduced()) {
        camDist = targetDist;
        renderOnce();
      }
    };
    const onDblClick = () => {
      rotY = 0.42; rotX = 0.14; targetDist = 6.6; velY = 0.004; velX = 0;
      if (isReduced()) { camDist = targetDist; renderOnce(); }
    };

    hostEl.addEventListener('pointerdown', onDown);
    hostEl.addEventListener('pointerup', onUp);
    hostEl.addEventListener('pointercancel', onUp);
    hostEl.addEventListener('pointermove', onMove);
    hostEl.addEventListener('wheel', onWheel, { passive: false });
    hostEl.addEventListener('dblclick', onDblClick);

    const resize = () => {
      const w = hostEl.clientWidth || 300;
      const h = hostEl.clientHeight || 260;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (isReduced()) renderOnce();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(hostEl);

    const loop = now => {
      if (!alive) return;
      if (isReduced()) {
        renderOnce();
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(loop);
      const t = (now - t0) / 1000;
      if (!drag) {
        rotY += velY;
        velY += (0.004 - velY) * 0.035;
        velX *= 0.88;
        rotX = Math.max(-0.85, Math.min(0.95, rotX + velX));
      }
      camDist += (targetDist - camDist) * 0.14;
      if (rawAssembly.userData.anim) rawAssembly.userData.anim(t);
      renderOnce();
    };
    loop(performance.now());

    return {
      label: spec.label,
      archetype: spec.archetype,
      spec,
      dispose() {
        alive = false;
        if (abortCtrl) abortCtrl.abort();
        if (raf) cancelAnimationFrame(raf);
        ro.disconnect();
        hostEl.removeEventListener('pointerdown', onDown);
        hostEl.removeEventListener('pointerup', onUp);
        hostEl.removeEventListener('pointercancel', onUp);
        hostEl.removeEventListener('pointermove', onMove);
        hostEl.removeEventListener('wheel', onWheel);
        hostEl.removeEventListener('dblclick', onDblClick);
        disposeObject3D(scene);
        texLib.dispose();
        studioEnv.dispose();
        renderer.dispose();
        try { renderer.forceContextLoss(); } catch (_) {}
        hostEl.innerHTML = '';
      },
    };
  }

  return { mount, pickSpec, pick };
})();
