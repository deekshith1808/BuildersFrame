import json
import os
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone


SKILL_ALIAS_GROUPS = {
    "ml": {"python", "tensorflow", "pytorch", "ml", "ai", "transformers", "nlp", "lightgbm", "prophet", "tinyml", "edge impulse", "librosa", "torchaudio", "1d-cnn", "acoustic"},
    "vision": {"opencv", "yolo", "yolov8", "yolov11", "mediapipe", "computer vision", "vision"},
    "embedded": {"embedded", "esp32", "arduino", "iot", "sensor", "sensors", "ble", "nrf", "lora", "lorawan", "piezoelectric", "modbus", "ros"},
    "geo": {"postgis", "gis", "leaflet", "mapbox", "sentinel", "satellite"},
    "frontend": {"react", "react native", "flutter", "pwa", "html5", "canvas", "phaser", "ui/ux", "figma", "dashboard", "indexeddb"},
    "backend": {"fastapi", "node", "node.js", "python", "sql", "sqlite", "postgres", "postgresql", "mqtt"},
    "security": {"web3", "cryptography", "solidity", "security", "forensics"},
    "dsp": {"signal processing", "dsp", "fft", "wavelets", "mne-python", "audio processing"},
    "systems": {"c++", "ros", "pcl", "gazebo", "docker"}
}


def _extract_skill_groups(skill_str):
    lower = skill_str.lower().strip()
    groups = set()
    for group_name, keywords in SKILL_ALIAS_GROUPS.items():
        if any(kw in lower for kw in keywords):
            groups.add(group_name)
    return lower, groups


def _parse_json_list(raw):
    if isinstance(raw, list):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return [s.strip() for s in raw.split(',') if s.strip()]
    return []


def calculate_personalization_match(student_profile, problem, hackathons=None, user_stack=None):
    """
    Explainable weighted personalization engine:
    Evaluates student capability level, normalized skill tokens & aliases,
    domain affinity, hardware readiness, team size, local hackathon alignment,
    and current saved stack context.
    """
    baseline = 30
    fit_reasons = []
    cautions = []

    student_level = (student_profile.get("level") or "Intermediate").capitalize()
    student_skills_raw = student_profile.get("skills") or []
    student_domains = [d.lower().strip() for d in (student_profile.get("domains") or [])]
    student_location = (student_profile.get("location") or "Tamil Nadu").lower()
    try:
        team_size = int(student_profile.get("team_size") or student_profile.get("teamSize") or 4)
    except (TypeError, ValueError):
        team_size = 4

    prob_difficulty = (problem.get("difficulty") or "Intermediate").capitalize()
    prob_category = problem.get("category") or "Software"
    prob_domain = problem.get("domain") or ""
    prob_id = problem.get("id")

    req_skills = _parse_json_list(problem.get("required_skills", "[]"))
    student_parsed = [_extract_skill_groups(s) for s in student_skills_raw]

    # 1. Normalized Skill Overlap & Alias Analysis (0..32 pts)
    matched_skills = []
    alias_matched_skills = []
    missing_skills = []
    overlap_credit = 0.0

    for req in req_skills:
        req_lower, req_groups = _extract_skill_groups(req)
        direct_hit = any(s_low in req_lower or req_lower in s_low for s_low, _ in student_parsed)
        if direct_hit:
            matched_skills.append(req)
            overlap_credit += 1.0
        else:
            alias_hit = any(bool(req_groups & s_groups) for _, s_groups in student_parsed if req_groups)
            if alias_hit:
                alias_matched_skills.append(req)
                overlap_credit += 0.6
            else:
                missing_skills.append(req)

    total_req = max(len(req_skills), 1)
    overlap_ratio = min(1.0, overlap_credit / total_req)
    skill_pts = round(32 * overlap_ratio)

    covered_list = matched_skills + [f"{s} (adjacent)" for s in alias_matched_skills]
    if overlap_ratio >= 0.6:
        fit_reasons.append(f"Strong technical coverage ({len(matched_skills)} direct, {len(alias_matched_skills)} adjacent of {len(req_skills)} required skills: {', '.join(covered_list[:4])}).")
    elif overlap_ratio >= 0.3:
        fit_reasons.append(f"Partial skill coverage ({', '.join(covered_list[:3])}); missing competencies ({', '.join(missing_skills[:2])}) can be paired via Team Matcher.")
    else:
        cautions.append(f"Notable skill gap: requires {', '.join(missing_skills[:3])}. Recruit a teammate or narrow scope before starting.")

    # 2. Capability Level Alignment (4..20 pts)
    level_weights = {
        "Beginner": {"Beginner": 20, "Intermediate": 10, "Advanced": 4},
        "Intermediate": {"Beginner": 14, "Intermediate": 20, "Advanced": 14},
        "Advanced": {"Beginner": 10, "Intermediate": 17, "Advanced": 20}
    }
    level_pts = level_weights.get(student_level, {}).get(prob_difficulty, 10)

    if student_level == "Beginner" and prob_difficulty == "Beginner":
        fit_reasons.append("Complexity matches a Beginner builder profile with manageable 1-loop MVP scope.")
    elif student_level == "Beginner" and prob_difficulty == "Advanced":
        cautions.append("Advanced technical ceiling: simplify to one verified input-to-output demo loop if tackling as a beginner.")
    elif student_level == prob_difficulty:
        fit_reasons.append(f"Complexity aligns directly with your {student_level} builder profile.")

    # 3. Domain Interest Alignment (0 or 12 pts)
    prob_dom_lower = prob_domain.lower()
    domain_pts = 0
    if any(
        d == prob_dom_lower
        or (d.startswith("smart mobility") and prob_dom_lower.startswith("smart mobility"))
        or (d.startswith("clean") and prob_dom_lower.startswith("clean"))
        or d in prob_dom_lower
        or prob_dom_lower in d
        for d in student_domains if d
    ):
        domain_pts = 12
        fit_reasons.append(f"Matches your selected domain interest in {prob_domain}.")

    # 4. Hardware vs Software Readiness (-8 to +6 pts)
    has_hardware_skill = any(
        k in " ".join(s.lower() for s in student_skills_raw)
        for k in ["iot", "embedded", "esp32", "arduino", "c++", "hardware", "sensor", "robotics", "lora"]
    )
    hardware_pts = 0
    if prob_category in ["Hardware", "Both"]:
        if has_hardware_skill:
            hardware_pts = 6
            fit_reasons.append("Hardware synergy: aligns with your embedded/IoT capability.")
        else:
            hardware_pts = -8
            cautions.append(f"Includes {prob_category} sensors/hardware, while your profile lists software-only skills.")

    # 5. Team Size Feasibility (-6 to +6 pts)
    team_pts = 0
    if team_size <= 1 and (prob_category == "Both" or prob_difficulty == "Advanced"):
        team_pts = -6
        cautions.append("Solo profile warning: multi-disciplinary Hardware+Software or Advanced problems are much easier with 3-6 teammates.")
    elif team_size >= 4 and prob_category in ["Both", "Hardware"]:
        team_pts = 6
        fit_reasons.append(f"Team size ({team_size} members) supports splitting software, hardware, and UI tracks in parallel.")
    elif team_size >= 2:
        team_pts = 2

    # 6. User Stack Synergy (-10 to +4 pts)
    stack_pts = 0
    if user_stack:
        existing_entry = next((s for s in user_stack if s.get("problem_id") == prob_id), None)
        if existing_entry and (existing_entry.get("stage") or "").lower() == "accomplished":
            stack_pts = -10
            cautions.append("Already marked Accomplished in My Stack.")
        elif any(
            (s.get("domain") or "").lower() == prob_dom_lower and (s.get("stage") or "").lower() in ("validating", "building")
            for s in user_stack
        ):
            stack_pts = 4
            fit_reasons.append(f"Complements your active {prob_domain} work in My Stack.")

    # 7. Hackathon Event Proximity (0..6 pts)
    recommended_hackathons = []
    event_pts = 0
    if hackathons:
        loc_tokens = [t.strip() for t in student_location.replace(",", " ").split() if len(t.strip()) > 2]
        for h in hackathons:
            matched_ids = _parse_json_list(h.get("matched_problem_ids", []))
            themes = _parse_json_list(h.get("themes", []))
            theme_match = any(t.lower() in prob_dom_lower or prob_dom_lower in t.lower() for t in themes)
            if prob_id in matched_ids or theme_match:
                h_loc_blob = f"{h.get('location', '')} {h.get('city', '')} {h.get('state', '')} {h.get('region', '')}".lower()
                is_local = any(tok in h_loc_blob for tok in loc_tokens)
                is_broad = (h.get("region") or "") in ("National", "Global", "Online")
                if is_local:
                    event_pts = max(event_pts, 6)
                elif is_broad:
                    event_pts = max(event_pts, 2)
                recommended_hackathons.append({
                    "id": h.get("id"),
                    "name": h.get("name"),
                    "dates": h.get("dates"),
                    "location": h.get("location"),
                    "format": h.get("format"),
                    "is_local_match": bool(is_local)
                })

        recommended_hackathons.sort(key=lambda x: not x["is_local_match"])
        if recommended_hackathons:
            top_evt = recommended_hackathons[0]
            local_tag = " (near your hub)" if top_evt["is_local_match"] else ""
            fit_reasons.append(f"Event alignment: maps to {len(recommended_hackathons)} listed events including '{top_evt['name']}'{local_tag}.")

    raw_total = baseline + skill_pts + level_pts + domain_pts + hardware_pts + team_pts + stack_pts + event_pts
    final_score = max(15, min(raw_total, 98))

    return {
        "match_score": final_score,
        "fit_reasons": fit_reasons,
        "cautions": cautions,
        "matched_skills": matched_skills,
        "alias_matched_skills": alias_matched_skills,
        "missing_skills": missing_skills,
        "recommended_hackathons": recommended_hackathons[:3],
        "score_breakdown": {
            "baseline": baseline,
            "skill_overlap": skill_pts,
            "level_fit": level_pts,
            "domain_fit": domain_pts,
            "hardware_fit": hardware_pts,
            "team_readiness": team_pts,
            "stack_synergy": stack_pts,
            "event_proximity": event_pts,
            "total": final_score
        },
        "scoring_method": "Profile-weighted heuristic (30 base + 32 skill/alias overlap + 20 level + 12 domain + hardware/team/stack/event adjustments)"
    }


class ProblemResearchAgent:
    """
    Profile-aware, template-guided research assistant for problem scoping,
    suggested starter architectures, historical prototype context, and sprint planning.
    Uses deterministic domain templates and user-profile matching (not a live LLM).
    """

    @staticmethod
    def run_deep_research(problem, student_profile=None):
        """
        Generates a profile-tailored, template-guided research dossier and starter plan.
        """
        title = problem.get("title", "")
        code = problem.get("code", "")
        domain = problem.get("domain", "")
        summary = problem.get("summary", "")
        affected = problem.get("affected_group", "")
        constraints = problem.get("constraints", "")
        difficulty = problem.get("difficulty", "Intermediate")
        category = problem.get("category", "Software")

        skills = _parse_json_list(problem.get("required_skills", "[]"))
        previous_prototypes = _parse_json_list(problem.get("previous_prototypes", "[]"))

        profile = student_profile or {}
        user_level = (profile.get("level") or "Intermediate").capitalize()
        user_skills = profile.get("skills") or []
        try:
            team_size = int(profile.get("team_size") or profile.get("teamSize") or 4)
        except (TypeError, ValueError):
            team_size = 4

        # Compute profile-specific overlap for tailored plan notes
        matched_skills = []
        missing_skills = []
        parsed_user_skills = [_extract_skill_groups(s) for s in user_skills]
        for req in skills:
            r_low, r_grp = _extract_skill_groups(req)
            if any(u_low in r_low or r_low in u_low or bool(r_grp & u_grp) for u_low, u_grp in parsed_user_skills):
                matched_skills.append(req)
            else:
                missing_skills.append(req)

        # Construct Architecture Blueprint based on domain & category
        if "Agriculture" in domain or "Crop" in title:
            arch = {
                "client_tier": "Flutter mobile interface with on-device camera capture and regional audio prompts.",
                "edge_ml": "Quantized MobileNetV3 (TFLite INT8) running locally on-device for low-latency classification.",
                "backend_db": "FastAPI sync endpoint + local SQLite lookup matrix for pesticide dosage guidance.",
                "hardware_bom": "Low-cost clip-on macro lens attachment paired with an ordinary student smartphone.",
                "key_apis": "Open-Meteo Weather API, ICAR crop advisory guidelines."
            }
            breakthrough = "Focus on offline on-device inference and acreage-calibrated dosage tables rather than cloud-only image uploads."
        elif "Mobility" in domain or "Pothole" in title or "SLAM" in title:
            arch = {
                "client_tier": "React Native telemetry logger capturing camera frames paired with smartphone IMU readings.",
                "edge_ml": "Lightweight detector (YOLOv8-nano) fused with accelerometer Z-axis spike filtering to curb shadow false positives.",
                "backend_db": "PostgreSQL + PostGIS (or SQLite spatial bounding boxes) for prioritizing road repair segments.",
                "hardware_bom": "Uses standard commuter phone sensors for road telemetry (or Jetson Nano/LiDAR simulation for AGV track).",
                "key_apis": "OpenStreetMap / Leaflet vector tiles."
            }
            breakthrough = "Combine vision bounding boxes with physical inertial/telemetry signals to cut down visual false positives."
        elif "Healthcare" in domain or "Vaccine" in title or "EEG" in title or "Sign" in title:
            arch = {
                "client_tier": "Accessible web or mobile verifier tailored for clinical triage / field health workers.",
                "edge_ml": "Compact on-device signal classifier (TFLite / ONNX / MediaPipe landmarks) keeping latency low without GPU servers.",
                "backend_db": "Lightweight local audit log (SQLite / state checkpoints) syncing when connectivity resumes.",
                "hardware_bom": "ESP32-C3 + digital temperature probe for cold-chain track, or standard webcam/OpenBCI simulation.",
                "key_apis": "Public health/clinical benchmark datasets (PhysioNet, ISLRTC, NHM guidelines)."
            }
            breakthrough = "Prioritize low-latency offline edge verification over continuous cellular connections or heavy cloud calls."
        elif "Education" in domain or "STEM" in title:
            arch = {
                "client_tier": "Offline-first Progressive Web App (PWA) with lightweight interactive Canvas simulations.",
                "edge_ml": "Local heuristic progress tracker with zero cloud runtime dependency.",
                "backend_db": "IndexedDB browser cache with opportunistic batch upload when a teacher connects online.",
                "hardware_bom": "Runs directly on entry-level Android tablets or classroom browsers.",
                "key_apis": "NCERT / DIKSHA syllabus topic outlines."
            }
            breakthrough = "Keep total bundle size tiny and store student progress locally first so lessons never block on network availability."
        elif "Cyber" in domain or "Audio" in title or "Voice" in title:
            arch = {
                "client_tier": "Desktop or web forensic inspector with live audio waveform & spectrogram comparison.",
                "edge_ml": "MFCC / Mel-spectrogram feature extraction feeding a compact 1D-CNN spoofing classifier.",
                "backend_db": "FastAPI streaming inference worker + SQLite alert log.",
                "hardware_bom": "Pure software pipeline using standard microphone / test audio input.",
                "key_apis": "ASVspoof benchmark samples & I4C fraud safety guidelines."
            }
            breakthrough = "Show clear visual spectrogram evidence and latency metrics within the first 2-3 seconds of sample audio."
        else:
            arch = {
                "client_tier": "Responsive web interface with accessible keyboard navigation and clear error states.",
                "edge_ml": "Lightweight PyTorch / Scikit-learn baseline model.",
                "backend_db": "FastAPI or Tornado REST API with SQLite / PostgreSQL persistence.",
                "hardware_bom": "Standard ESP32 / microcontroller node if IoT sensors are needed, else pure software.",
                "key_apis": "Government Open Data Platform (data.gov.in) & open public APIs."
            }
            breakthrough = "Focus on one complete end-to-end verifiable workflow with clear source attribution."

        # Profile-tailored recommendation note
        if user_skills:
            coverage_note = (
                f"Tailored for your {user_level} profile (Team of {team_size}): "
                f"you already cover {', '.join(matched_skills) if matched_skills else 'core general engineering'}. "
                + (f"Plan extra time or recruit teammates for: {', '.join(missing_skills)}." if missing_skills else "Your listed skills cover every stated requirement.")
            )
        else:
            coverage_note = f"Tailored for a {user_level} profile (Team of {team_size}): select your skills in Matchmaker for exact gap notes."

        if team_size <= 1:
            team_split = "Solo build plan: pick 1 narrow input-to-output flow and use mock/replay sensor data rather than building custom hardware + mobile + backend simultaneously."
        elif team_size <= 3:
            team_split = f"Small squad ({team_size} builders): split into (1) Model/Data pipeline, (2) API + UI prototype, and (3) Validation & Demo script."
        else:
            team_split = f"Full squad ({team_size} builders): assign dedicated owners to Core Engine/ML, Frontend UX, Hardware/Data Integration, and Field Validation/Brief."

        roadmap = [
            {
                "phase": "Hours 0 - 6: Scope & Validation Set",
                "tasks": [
                    f"Freeze scope to 1 primary user flow for {affected}.",
                    "Assemble 50-200 clean local test samples before training or tuning models.",
                    f"{team_split}"
                ]
            },
            {
                "phase": "Hours 6 - 18: Core Engine & API",
                "tasks": [
                    f"Build baseline logic using your existing strengths ({', '.join(matched_skills[:3]) if matched_skills else 'selected stack'}).",
                    "Create deterministic API responses and persist sample outputs in SQLite.",
                    "Handle offline/fallback edge cases explicitly."
                ]
            },
            {
                "phase": "Hours 18 - 30: End-to-End UI & Edge Cases",
                "tasks": [
                    "Connect frontend controls cleanly with loading, empty, and error states.",
                    "Add a sample/test input switcher so reviewers can test noisy inputs live.",
                    "Measure actual inference latency and payload footprint."
                ]
            },
            {
                "phase": "Hours 30 - 36: Testing & Brief Export",
                "tasks": [
                    "Run through all 5 user-validation assumptions with realistic edge inputs.",
                    "Record a short local fallback video in case demo hardware/network drops.",
                    "Export your Markdown project brief and align Q&A defense notes."
                ]
            }
        ]

        interview_prompts = [
            f"To {affected}: When this issue occurs today, what manual workaround do you rely on, and what does it cost?",
            "What happens when internet connectivity or electrical power is unavailable during real use?",
            "What specific signal or alert threshold would actually prompt immediate action rather than being ignored?",
            "If a tool displays a recommendation, what evidence or explanation would make you trust it?",
            "Who has operational authority to test or adopt a pilot in your department or community?"
        ]

        judge_prep = [
            {
                "question": "How does your system handle noisy real-world inputs outside clean test data?",
                "defense": "Suggested angle: include explicit confidence thresholds and safe fallback guidance when sensor/camera inputs degrade."
            },
            {
                "question": "Why not rely on a generic cloud API?",
                "defense": "Suggested angle: highlight offline constraints, recurring cost limits, and privacy/latency constraints stated in the brief."
            },
            {
                "question": "What distinguishes your approach from earlier student attempts?",
                "defense": f"Suggested angle: {breakthrough}"
            }
        ]

        return {
            "problem_id": problem.get("id"),
            "problem_code": code,
            "title": title,
            "affected_group": affected,
            "summary": summary,
            "constraints": constraints,
            "architecture_blueprint": arch,
            "breakthrough_advantage": breakthrough,
            "profile_tailoring": {
                "user_level": user_level,
                "team_size": team_size,
                "matched_skills": matched_skills,
                "missing_skills": missing_skills,
                "coverage_note": coverage_note,
                "team_split": team_split
            },
            "hackathon_roadmap": roadmap,
            "interview_prompts": interview_prompts,
            "judge_prep": judge_prep,
            "previous_prototypes": previous_prototypes,
            "skills": skills,
            "assistant_mode": "template-guided"
        }

    @staticmethod
    def answer_problem_query(problem, user_query, student_profile=None):
        """
        Profile-aware template-guided Q&A helper for a specific problem statement.
        """
        query_lower = user_query.lower()
        title = problem.get("title", "")
        code = problem.get("code", "")
        domain = problem.get("domain", "")
        profile = student_profile or {}
        user_level = (profile.get("level") or "Intermediate").capitalize()
        user_skills = profile.get("skills") or []
        try:
            team_size = int(profile.get("team_size") or profile.get("teamSize") or 4)
        except (TypeError, ValueError):
            team_size = 4

        if any(w in query_lower for w in ["database", "schema", "table", "sql"]):
            response = (
                f"### Suggested Database Schema (Starting Point) for {code} ({title})\n\n"
                f"For a {user_level} team of {team_size}, start with a clean SQLite or PostgreSQL schema:\n\n"
                f"```sql\n"
                f"CREATE TABLE incident_records (\n"
                f"    id VARCHAR(36) PRIMARY KEY,\n"
                f"    timestamp TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n"
                f"    latitude DECIMAL(9,6) NOT NULL,\n"
                f"    longitude DECIMAL(9,6) NOT NULL,\n"
                f"    severity_level VARCHAR(16) NOT NULL,\n"
                f"    model_confidence FLOAT NOT NULL,\n"
                f"    telemetry_payload TEXT,\n"
                f"    status VARCHAR(20) DEFAULT 'unresolved'\n"
                f");\n\n"
                f"CREATE TABLE remediation_actions (\n"
                f"    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
                f"    incident_id VARCHAR(36) REFERENCES incident_records(id),\n"
                f"    recommended_action TEXT NOT NULL,\n"
                f"    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n"
                f");\n"
                f"```\n\n"
                f"**Suggested starting note**: Index `latitude`/`longitude` (or `status` + `timestamp`) to keep queries fast."
            )
        elif any(w in query_lower for w in ["skill", "team", "role", "stack", "gap", "member"]):
            req_skills = _parse_json_list(problem.get("required_skills", "[]"))
            parsed_user = [_extract_skill_groups(s) for s in user_skills]
            matched = [r for r in req_skills if any(u_low in r.lower() or r.lower() in u_low or bool(_extract_skill_groups(r)[1] & u_grp) for u_low, u_grp in parsed_user)]
            missing = [r for r in req_skills if r not in matched]
            response = (
                f"### Profile-Tailored Skill & Role Plan for {code}\n\n"
                f"- **Your Profile**: {user_level} level, team of {team_size}, listed skills: {', '.join(user_skills) if user_skills else 'None saved yet'}\n"
                f"- **Already Covered**: {', '.join(matched) if matched else 'None directly matched — consider scoping around your primary stack'}\n"
                f"- **Missing / Recruit via Team Matcher**: {', '.join(missing) if missing else 'All core required skills are covered!'}\n\n"
                f"**Suggested Split**: Keep one person focused on the end-to-end working UI loop while others wire data ingestion and validation tests."
            )
        elif any(w in query_lower for w in ["pitch", "presentation", "judges", "slide", "demo"]):
            response = (
                f"### Suggested 3-Minute Pitch Outline for {code}\n\n"
                f"**0:00 - 0:30 (Problem & Affected Group)**:\n"
                f"\"Today, {problem.get('affected_group', 'affected groups')} encounter a concrete bottleneck: {problem.get('context', 'existing tools miss local constraints.')} Here is what our team scoped for {code}.\"\n\n"
                f"**0:30 - 1:45 (Working Demo)**:\n"
                f"\"Walk through one complete flow under realistic constraints (such as offline operation or noisy inputs), showing exact measured latency and outputs.\"\n\n"
                f"**1:45 - 2:30 (Stack Trade-offs & Cost)**:\n"
                f"\"Explain why your {user_level} squad selected this architecture and how it respects the stated cost/hardware bounds.\"\n\n"
                f"**2:30 - 3:00 (Next Validation Step)**:\n"
                f"\"Note what still needs field testing with {problem.get('organization', 'stakeholders')} beyond the prototype.\""
            )
        elif any(w in query_lower for w in ["dataset", "data", "training", "download"]):
            response = (
                f"### Suggested Public Dataset Places to Check for {code} ({title})\n\n"
                f"1. **Government Open Data**: Search [data.gov.in](https://data.gov.in) under '{domain}'.\n"
                f"2. **Public Archives**: Check Kaggle, Hugging Face Datasets, or domain academic sets and verify licensing before use.\n"
                f"3. **Local Test Set**: Gather 30-100 realistic samples under noisy lighting/audio conditions to test failure modes."
            )
        else:
            response = (
                f"### Profile-Aware Research Note for {code} (Template Suggestion)\n\n"
                f"Regarding **{user_query}** for a **{user_level}** profile (team of {team_size}):\n\n"
                f"- **Stated Constraint**: {problem.get('constraints', 'Check the problem dossier constraints before scoping.')}\n"
                f"- **Your Covered Skills**: {', '.join(user_skills[:5]) if user_skills else 'Update your skills in Matchmaker for tighter guidance.'}\n"
                f"- **Suggested Next Step**: Save {code} to **My Stack** under 'Validating', test the 5 field prompts, and check **Team Matcher** for any missing skills.\n\n"
                f"*Note: Generated by BuildersFrame's profile-aware template rules rather than a live LLM.*"
            )

        return response


class BuildersFrameAssistant:
    """
    AI Mission Copilot powering POST /api/ai-agent/ask.
    Uses live GEMINI_API_KEY / OPENAI_API_KEY when set in environment/.env;
    otherwise runs a fast, deterministic retrieval-augmented engine over all
    problems, hackathons, city filters, stack items, and platform workflows.
    """

    @staticmethod
    def _tokenize(text: str) -> set:
        stop = {
            "the", "and", "for", "with", "that", "this", "from", "what", "which", "how",
            "can", "you", "are", "about", "find", "show", "give", "help", "need", "want",
            "best", "good", "some", "near", "around", "into", "using", "build", "make",
            "project", "hackathon", "hackathons", "problem", "problems", "challenge", "challenges",
        }
        toks = re.findall(r"[a-z0-9]{3,}", (text or "").lower())
        return {t for t in toks if t not in stop}

    @staticmethod
    def _score_problem(prob: dict, query_low: str, q_tokens: set, ctx: dict) -> float:
        score = 0.0
        pid = str(prob.get("id") or "")
        code = str(prob.get("code") or "").lower()
        title = str(prob.get("title") or "").lower()
        domain = str(prob.get("domain") or "").lower()
        summary = str(prob.get("summary") or "").lower()
        org = str(prob.get("organization") or "").lower()
        skills = [str(s).lower() for s in _parse_json_list(prob.get("required_skills", []))]
        blob = f"{code} {title} {domain} {summary} {org} {' '.join(skills)}"

        if ctx.get("problem_id") and (ctx["problem_id"] == pid or str(ctx["problem_id"]).lower() == code):
            score += 40.0
        if code and code in query_low:
            score += 30.0
        for tok in q_tokens:
            if tok in title:
                score += 6.0
            elif tok in domain:
                score += 5.0
            elif any(tok in s for s in skills):
                score += 4.5
            elif tok in summary or tok in org:
                score += 2.5
        if "beginner" in query_low and str(prob.get("difficulty") or "").lower() == "beginner":
            score += 6.0
        if "hardware" in query_low and str(prob.get("category") or "").lower() in ("hardware", "both"):
            score += 5.0
        if "software" in query_low and str(prob.get("category") or "").lower() in ("software", "both"):
            score += 4.0
        if ctx.get("stack_ids") and pid in ctx["stack_ids"]:
            score += 2.0
        score += float(prob.get("builders_rating") or 8.0) * 0.25
        return score

    @staticmethod
    def _score_hackathon(hack: dict, query_low: str, q_tokens: set, city_hint: str) -> float:
        if str(hack.get("status") or "").lower() == "closed":
            return -10.0
        score = 1.0
        name = str(hack.get("name") or "").lower()
        city = str(hack.get("city") or "").lower()
        loc = str(hack.get("location") or "").lower()
        state = str(hack.get("state") or "").lower()
        region = str(hack.get("region") or "").lower()
        themes = " ".join(str(t).lower() for t in _parse_json_list(hack.get("themes", [])))
        blob = f"{name} {city} {loc} {state} {region} {themes}"

        if city_hint:
            c_low = city_hint.lower().strip()
            if c_low and (c_low in city or c_low in loc):
                score += 18.0
            elif c_low and c_low in state:
                score += 9.0
        for tok in q_tokens:
            if tok in city or tok in loc:
                score += 12.0
            elif tok in name:
                score += 7.0
            elif tok in themes or tok in region:
                score += 4.0
        if "online" in query_low and str(hack.get("format") or "").lower() == "online":
            score += 8.0
        if str(hack.get("status") or "").lower() == "ongoing":
            score += 2.0
        return score

    PROVIDERS = [
        {
            "id": "gemini",
            "label": "Google Gemini",
            "env_var": "GEMINI_API_KEY",
            "model_env": "GEMINI_MODEL",
            "default_model": "gemini-2.5-flash",
            "models": ["gemini-2.5-flash", "gemini-2.0-flash"],
        },
        {
            "id": "groq",
            "label": "Groq (Llama 3.3)",
            "env_var": "GROQ_API_KEY",
            "model_env": "GROQ_MODEL",
            "default_model": "llama-3.3-70b-versatile",
            "models": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
        },
        {
            "id": "openai",
            "label": "OpenAI",
            "env_var": "OPENAI_API_KEY",
            "model_env": "OPENAI_MODEL",
            "default_model": "gpt-4o-mini",
            "models": ["gpt-4o-mini", "gpt-4.1-mini"],
        },
        {
            "id": "openrouter",
            "label": "OpenRouter",
            "env_var": "OPENROUTER_API_KEY",
            "model_env": "OPENROUTER_MODEL",
            "default_model": "google/gemini-2.0-flash-001",
            "models": ["google/gemini-2.0-flash-001", "anthropic/claude-3.5-haiku"],
        },
        {
            "id": "anthropic",
            "label": "Anthropic Claude",
            "env_var": "ANTHROPIC_API_KEY",
            "model_env": "ANTHROPIC_MODEL",
            "default_model": "claude-3-5-haiku-latest",
            "models": ["claude-3-5-haiku-latest", "claude-3-5-sonnet-latest"],
        },
    ]

    SETUP_HINT = (
        "Add GEMINI_API_KEY, GROQ_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY, "
        "or ANTHROPIC_API_KEY to .env to activate live cloud LLM responses."
    )

    @classmethod
    def get_providers_status(cls) -> dict:
        providers = []
        active_provider = "local_rag_engine"
        active_model = "buildersframe-rag-v4"
        live_configured = False

        for spec in cls.PROVIDERS:
            key = (os.environ.get(spec["env_var"]) or "").strip()
            configured = bool(key)
            env_model = (os.environ.get(spec["model_env"]) or "").strip()
            default_model = env_model or spec["default_model"]
            models = list(spec["models"])
            if env_model and env_model not in models:
                models.insert(0, env_model)
            providers.append({
                "id": spec["id"],
                "label": spec["label"],
                "env_var": spec["env_var"],
                "configured": configured,
                "default_model": default_model,
                "models": models,
            })
            if configured and not live_configured:
                live_configured = True
                active_provider = spec["id"]
                active_model = default_model

        return {
            "status": "success",
            "active_provider": active_provider,
            "active_model": active_model,
            "live_configured": live_configured,
            "setup_hint": "" if live_configured else cls.SETUP_HINT,
            "providers": providers,
        }

    @staticmethod
    def _clean_history(history) -> list:
        if not isinstance(history, list):
            return []
        cleaned = []
        for item in history[-6:]:
            if not isinstance(item, dict):
                continue
            role = str(item.get("role") or "").strip().lower()
            if role not in ("user", "assistant"):
                continue
            content = str(item.get("content") or "").strip()[:900]
            if content:
                cleaned.append({"role": role, "content": content})
        return cleaned

    @staticmethod
    def _safe_model_name(model_name: str, fallback: str) -> str:
        cand = (model_name or "").strip()
        if cand and re.match(r"^[a-zA-Z0-9._:/-]{2,80}$", cand):
            return cand
        return fallback

    @classmethod
    def _call_provider(cls, provider_id: str, model_name: str, message: str, system_prompt: str, history: list):
        spec = next((p for p in cls.PROVIDERS if p["id"] == provider_id), None)
        if not spec:
            return None
        api_key = (os.environ.get(spec["env_var"]) or "").strip()
        if not api_key:
            return None

        default_model = (os.environ.get(spec["model_env"]) or "").strip() or spec["default_model"]
        model = cls._safe_model_name(model_name, default_model)

        if provider_id == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            contents = []
            for turn in history:
                g_role = "model" if turn["role"] == "assistant" else "user"
                contents.append({"role": g_role, "parts": [{"text": turn["content"]}]})
            contents.append({"role": "user", "parts": [{"text": message}]})
            payload = json.dumps({
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": contents,
                "generationConfig": {"temperature": 0.35, "maxOutputTokens": 750},
            }).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=payload,
                headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read(256 * 1024).decode("utf-8"))
                cands = data.get("candidates") or []
                parts = ((cands[0].get("content") or {}).get("parts") or []) if cands else []
                text = "".join(p.get("text", "") for p in parts).strip()
                return (text, provider_id, model) if text else None
            except Exception:
                return None

        if provider_id == "anthropic":
            url = "https://api.anthropic.com/v1/messages"
            msgs = [{"role": t["role"], "content": t["content"]} for t in history]
            msgs.append({"role": "user", "content": message})
            payload = json.dumps({
                "model": model,
                "max_tokens": 750,
                "temperature": 0.35,
                "system": system_prompt,
                "messages": msgs,
            }).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=payload,
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read(256 * 1024).decode("utf-8"))
                blocks = data.get("content") or []
                text = "".join(b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text").strip()
                return (text, provider_id, model) if text else None
            except Exception:
                return None

        # OpenAI-compatible chat completions: openai, groq, openrouter
        endpoint_map = {
            "openai": "https://api.openai.com/v1/chat/completions",
            "groq": "https://api.groq.com/openai/v1/chat/completions",
            "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        }
        url = endpoint_map[provider_id]
        msgs = [{"role": "system", "content": system_prompt}]
        for turn in history:
            msgs.append({"role": turn["role"], "content": turn["content"]})
        msgs.append({"role": "user", "content": message})

        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        }
        if provider_id == "openrouter":
            headers["HTTP-Referer"] = "https://buildersframe.org"
            headers["X-Title"] = "BuildersFrame Mission Copilot"

        payload = json.dumps({
            "model": model,
            "temperature": 0.35,
            "max_tokens": 750,
            "messages": msgs,
        }).encode("utf-8")
        req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read(256 * 1024).decode("utf-8"))
            choices = data.get("choices") or []
            text = ((choices[0].get("message") or {}).get("content") or "").strip() if choices else ""
            return (text, provider_id, model) if text else None
        except Exception:
            return None

    @classmethod
    def _call_live_llm(cls, message: str, system_prompt: str, history: list = None, provider: str = "auto", model: str = None):
        clean_hist = cls._clean_history(history)
        req_prov = (provider or "auto").strip().lower()
        if req_prov in ("local", "local_rag_engine", "offline"):
            return None

        if req_prov != "auto":
            return cls._call_provider(req_prov, model, message, system_prompt, clean_hist)

        for spec in cls.PROVIDERS:
            if (os.environ.get(spec["env_var"]) or "").strip():
                res = cls._call_provider(spec["id"], model, message, system_prompt, clean_hist)
                if res:
                    return res
        return None

    @classmethod
    def ask(
        cls,
        message: str,
        context: dict = None,
        problems: list = None,
        hackathons: list = None,
        history: list = None,
        provider: str = "auto",
        model: str = None,
    ) -> dict:
        clean_msg = (message or "").strip()[:1200]
        ctx = context if isinstance(context, dict) else {}
        probs = problems or []
        hacks = hackathons or []
        clean_hist = cls._clean_history(history)

        # Combine current turn with previous user turn for follow-up retrieval awareness
        prev_user = " ".join(t["content"] for t in clean_hist[-2:] if t["role"] == "user")
        retrieval_text = f"{clean_msg} {prev_user}".strip() if len(clean_msg.split()) <= 5 else clean_msg
        query_low = clean_msg.lower()
        q_tokens = cls._tokenize(retrieval_text)

        city_hint = (ctx.get("city") or "").strip()
        if not city_hint:
            city_aliases = {
                "chennai": "Chennai", "madras": "Chennai", "coimbatore": "Coimbatore",
                "bengaluru": "Bengaluru", "bangalore": "Bengaluru", "hyderabad": "Hyderabad",
                "mumbai": "Mumbai", "bombay": "Mumbai", "delhi": "Delhi", "pune": "Pune",
                "kolkata": "Kolkata", "calcutta": "Kolkata", "kochi": "Kochi", "cochin": "Kochi",
                "online": "Online",
            }
            for alias, canon in city_aliases.items():
                if alias in query_low:
                    city_hint = canon
                    break

        ranked_probs = sorted(
            probs,
            key=lambda p: cls._score_problem(p, retrieval_text.lower(), q_tokens, ctx),
            reverse=True,
        )
        top_probs = ranked_probs[:4]

        ranked_hacks = sorted(
            hacks,
            key=lambda h: cls._score_hackathon(h, retrieval_text.lower(), q_tokens, city_hint),
            reverse=True,
        )
        top_hacks = [h for h in ranked_hacks if str(h.get("status") or "").lower() != "closed"][:3]

        suggested_problems = [
            {
                "id": p.get("id"),
                "code": p.get("code"),
                "title": p.get("title"),
                "domain": p.get("domain"),
                "difficulty": p.get("difficulty"),
                "category": p.get("category"),
            }
            for p in top_probs
        ]
        suggested_hackathons = [
            {
                "id": h.get("id"),
                "name": h.get("name"),
                "city": h.get("city") or h.get("location"),
                "dates": h.get("dates"),
                "format": h.get("format"),
                "status": h.get("status"),
                "official_url": h.get("official_url"),
            }
            for h in top_hacks
        ]

        active_prob = None
        if ctx.get("problem_id"):
            pid = str(ctx["problem_id"]).lower()
            active_prob = next((p for p in probs if str(p.get("id") or "").lower() == pid or str(p.get("code") or "").lower() == pid), None)

        stack_ids = ctx.get("stack_ids") or []
        stack_probs = [p for p in probs if p.get("id") in stack_ids][:5]
        stack_summary = ", ".join(f"{p.get('code')} ({p.get('domain')})" for p in stack_probs) or "Empty"

        prob_ctx_lines = "\n".join(
            f"- [{p.get('code')}] {p.get('title')} ({p.get('domain')}, {p.get('difficulty')}, {p.get('category')}, "
            f"skills: {', '.join(_parse_json_list(p.get('required_skills'))[:4])}; constraints: {str(p.get('constraints') or '')[:140]})"
            for p in top_probs
        )
        hack_ctx_lines = "\n".join(
            f"- {h.get('name')} | {h.get('city') or h.get('location')} | {h.get('dates')} | {h.get('format')} | Prize: {h.get('prize_pool') or 'TBD'}"
            for h in top_hacks
        )
        system_prompt = (
            "You are BuildersFrame Mission Copilot helping college hackathon students discover verified real-world "
            "engineering problems, scope realistic 36-hour prototypes, evaluate hardware/software trade-offs, and "
            "target upcoming hackathons. Cite specific challenge codes and constraints from the grounded context below. "
            "Be crisp, analytical, and honest.\n"
            f"Catalog: {len(probs)} problems, {len(hacks)} hackathons. Active city: {city_hint or 'Any'}. User Stack: {stack_summary}.\n"
            f"Top grounded challenges:\n{prob_ctx_lines}\n"
            f"Top grounded upcoming hackathons:\n{hack_ctx_lines}"
        )

        live_res = cls._call_live_llm(clean_msg, system_prompt, history=clean_hist, provider=provider, model=model)
        if live_res:
            live_reply, used_provider, used_model = live_res
            return {
                "status": "success",
                "engine": "live_llm",
                "provider": used_provider,
                "model": used_model,
                "setup_hint": "",
                "reply": live_reply,
                "suggested_problems": suggested_problems,
                "suggested_hackathons": suggested_hackathons,
                "follow_ups": [
                    f"Give me a 36-hour sprint & BOM plan for {top_probs[0].get('code')}" if top_probs else "Suggest beginner hardware problems",
                    f"Compare top 2 challenges for a 4-member team",
                    f"Show upcoming hackathons near {city_hint or 'Chennai'}",
                ],
            }

        # Analytical local retrieval-augmented engine
        wants_compare = any(w in query_low for w in ("compare", "vs", "versus", "which one", "better between", "choose between"))
        wants_hack = any(w in query_low for w in ("hackathon", "event", "chennai", "coimbatore", "bengaluru", "bangalore", "hyderabad", "mumbai", "delhi", "pune", "kolkata", "kochi", "near", "city", "upcoming"))
        wants_bom_arch = any(w in query_low for w in ("architecture", "bom", "hardware", "sensor", "cost", "budget", "circuit", "schema", "database", "tech stack", "pitfall"))
        wants_stack = any(w in query_low for w in ("stack", "kanban", "sprint", "plan", "36h", "36-hour", "roadmap", "checklist", "pitch", "role", "team split"))
        wants_site = any(w in query_low for w in ("how to use", "feature", "sky mode", "constellation", "3d", "matchmaker", "gps", "location"))

        target_prob = active_prob or (top_probs[0] if top_probs else None)
        lines = []

        if wants_compare and len(top_probs) >= 2:
            p1, p2 = top_probs[0], top_probs[1]
            s1 = ", ".join(_parse_json_list(p1.get("required_skills"))[:4])
            s2 = ", ".join(_parse_json_list(p2.get("required_skills"))[:4])
            lines.append(f"**Side-by-Side Comparison: `{p1.get('code')}` vs `{p2.get('code')}`**")
            lines.append(f"• **{p1.get('code')} — {p1.get('title')}**: {p1.get('difficulty')} · {p1.get('category')} · Rating {p1.get('builders_rating')}/10 · Stack: `{s1}`.")
            lines.append(f"• **{p2.get('code')} — {p2.get('title')}**: {p2.get('difficulty')} · {p2.get('category')} · Rating {p2.get('builders_rating')}/10 · Stack: `{s2}`.")
            lines.append(f"\n**Verdict:** Pick `{p1.get('code')}` if your team wants `{p1.get('domain')}` impact ({p1.get('category')}), or `{p2.get('code')}` for `{p2.get('domain')}` ({p2.get('category')}). Verify the hardware/offline constraints before locking your sprint.")
        elif wants_bom_arch and target_prob:
            req = _parse_json_list(target_prob.get("required_skills"))
            pitfalls = _parse_json_list(target_prob.get("previous_prototypes"))
            lines.append(f"**Architecture & Constraints Analysis — `{target_prob.get('code')}`: {target_prob.get('title')}**")
            lines.append(f"• **Core Stack:** {', '.join(req[:5]) or 'Python, FastAPI, Web UI'}")
            if target_prob.get("constraints"):
                lines.append(f"• **Hard Constraints:** {target_prob.get('constraints')}")
            if target_prob.get("sample_solution_direction"):
                lines.append(f"• **Recommended Build Path:** {target_prob.get('sample_solution_direction')}")
            if pitfalls and isinstance(pitfalls[0], dict):
                lines.append(f"• **Pitfall to Avoid:** Earlier attempts tried *{pitfalls[0].get('prototype_summary', '')}* — failed because: {pitfalls[0].get('shortcoming', '')}")
            if target_prob.get("hints"):
                lines.append(f"• **Judge Edge:** {target_prob.get('hints')}")
        elif active_prob and not wants_hack:
            req = _parse_json_list(active_prob.get("required_skills"))
            lines.append(f"**Focused Challenge — `{active_prob.get('code')}`: {active_prob.get('title')}**")
            lines.append(f"{active_prob.get('summary')}")
            if active_prob.get("constraints"):
                lines.append(f"• **Key Constraints:** {active_prob.get('constraints')}")
            if req:
                lines.append(f"• **Core Stack:** {', '.join(req[:5])}")
            if active_prob.get("sample_solution_direction"):
                lines.append(f"• **Starting Architecture:** {active_prob.get('sample_solution_direction')}")
            if active_prob.get("hints"):
                lines.append(f"• **Judge Edge:** {active_prob.get('hints')}")
        elif wants_hack:
            loc_label = city_hint or "India & Online"
            lines.append(f"**Upcoming Hackathons Matched for {loc_label}** ({len(top_hacks)} highlighted from {len(hacks)} tracked events):")
            for h in top_hacks:
                lines.append(f"• **{h.get('name')}** — {h.get('city') or h.get('location')} ({h.get('format')}, {h.get('dates')}). Prize: {h.get('prize_pool') or 'Awards & Mentorship'}.")
            lines.append("\nTip: Use **Use my location** or **Search live hackathons** in the Hackathons tab to pull newly listed events for your city in real time.")
        elif wants_stack:
            target_tag = f" · Target `{target_prob.get('code')}`" if target_prob else ""
            lines.append(f"**36-Hour Hackathon Sprint & Team Split** ({len(stack_ids)} saved in My Stack{target_tag}):")
            lines.append("• **Hours 0–6 (Scope & Validation):** Freeze 1 primary user loop, assemble 20+ realistic noisy test cases, and confirm BOM/offline constraints.")
            lines.append("• **Hours 6–20 (Core Pipeline):** Assign 2 builders to Core Model/Hardware/API and 2 builders to UI + Field Validation so integration starts by Hour 16.")
            lines.append("• **Hours 20–30 (Failure Modes):** Add offline fallback, calibration checks, and measure real latency/accuracy numbers.")
            lines.append("• **Hours 30–36 (Demo & Pitch):** Record a 60s backup demo clip and export the 6-slide Pitch Deck & Project Brief.")
        elif wants_site:
            lines.append(f"**BuildersFrame Workspace Guide** ({len(probs)} curated problems · {len(hacks)} verified hackathons):")
            lines.append("• **Challenges & 3D Lab:** Click any challenge card to inspect its interactive 3D engineering assembly, constraints, prior-art pitfalls, and validated live discovery.")
            lines.append("• **Matchmaker:** Select your skills to rank all challenges with transparent weighted scoring.")
            lines.append("• **Hackathons + GPS:** Use **Use my location** or pick a city chip (Chennai, Bengaluru, Coimbatore, etc.) + run live web discovery.")
            lines.append("• **My Stack:** Drag cards across Exploring → Validating → Building → Accomplished.")
        else:
            lines.append(f"**Top Matched Real-World Challenges** (retrieved from {len(probs)} verified statements):")
            for p in top_probs[:3]:
                req = ", ".join(_parse_json_list(p.get("required_skills"))[:4])
                lines.append(f"• **`{p.get('code')}` — {p.get('title')}** ({p.get('domain')} · {p.get('difficulty')} · `{req}`)")
            if top_hacks:
                h0 = top_hacks[0]
                lines.append(f"\n**Closest Active Event:** {h0.get('name')} ({h0.get('city') or h0.get('location')}, {h0.get('dates')}).")

        follow_ups = [
            f"Explain architecture, constraints & pitfalls for {top_probs[0].get('code')}" if top_probs else "Suggest beginner hardware problems",
            f"Compare {top_probs[0].get('code')} vs {top_probs[1].get('code')}" if len(top_probs) >= 2 else "Give me a 36-hour sprint plan",
            f"Find upcoming hackathons in {city_hint or 'Chennai'}",
        ]
        return {
            "status": "success",
            "engine": "local_rag_engine",
            "provider": "local_rag_engine",
            "model": "buildersframe-rag-v4",
            "setup_hint": cls.SETUP_HINT,
            "reply": "\n".join(lines),
            "suggested_problems": suggested_problems,
            "suggested_hackathons": suggested_hackathons,
            "follow_ups": follow_ups,
        }


def get_ai_providers_status() -> dict:
    """Module-level convenience helper returning configured status for all 5 LLM providers + local RAG."""
    return BuildersFrameAssistant.get_providers_status()
