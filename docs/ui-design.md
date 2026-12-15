# UI Design Specification — JUCIS Reception Dashboard

## 1. Visual Aesthetic & Theme
- **Design Language:** Modern, serene healthcare SaaS dashboard combining soft glassmorphism, pastel gradients, crisp geometric sans-serif typography, and layered card elevation.
- **Canvas Background:** Cool, ultra-light icy blue-gray (`#F4F7FC` to `#EEF3FB` subtle gradient) providing high contrast for elevated white cards.
- **Color Palette:**
  - **Primary Brand Blue:** Deep cobalt-to-royal blue gradient (`#163E9C` → `#2563EB`) for the top navigation bar and primary actions.
  - **Hero Banner Gradient:** Soft horizontal pastel gradient transitioning from sky blue (`#E6F0FF`) through pale lavender (`#ECE8FF`) to soft periwinkle (`#E3EAFF`), accented with subtle white line-art medical illustrations on the right.
  - **Semantic Status Accents:**
    - *Visits Today:* Cobalt Blue (`#2563EB` border/icon, `#F0F6FF` card tint)
    - *Waiting:* Warm Amber/Ochre (`#D97706` border/icon, `#FFFBEB` card tint)
    - *With Doctor:* Vibrant Purple (`#7C3AED` border/icon, `#F5F3FF` card tint)
    - *Completed:* Emerald Green (`#059669` border/icon, `#ECFDF5` card tint)

## 2. Layout & Spatial Hierarchy
The interface follows a clean, centered, single-column container layout divided into four horizontal tiers with generous vertical spacing and rounded corners (`12px`–`16px`):

### A. Top Navigation Bar (Full-Width Header)
- **Left:** Jimma University official crest emblem paired with bold white title (`JUCIS`) and muted subtitle (`Jimma University Clinic`).
- **Right:** Frosted translucent pill container (`rgba(255, 255, 255, 0.15)`) housing role-based navigation tabs:
  - `Reception` (Active state: solid lighter blue pill background with crisp white bold text)
  - `Doctor` (Inactive state: muted white text)
  - `Admin` (Inactive state: muted white text)

### B. Welcome Hero Banner
- Full-container-width rounded banner with a thin subtle border (`1px solid rgba(255, 255, 255, 0.8)`).
- **Left Content:** Bold dark navy greeting (`Welcome, Hanna Girma 👋`) above a muted slate instruction subtitle (`Find a student or check who is waiting.`).
- **Right Content:** Translucent white pill badge displaying a calendar icon and the current date (`Sat 28 Nov 2026`), layered over faint vector medical line art.

### C. KPI Summary Row (4-Column Grid)
Four equal-width metric cards featuring a `3px` colored top accent bar, soft pastel-tinted fill, and subtle drop shadows:
1. **Visits today:** Calendar-plus icon, large bold metric (`1`), label `Visits today` with a small upward trend line icon.
2. **Waiting:** Seated person with clock icon, large bold metric (`1`), label `Waiting`.
3. **With doctor:** Stethoscope icon, large bold metric (`0`), label `With doctor`.
4. **Completed:** Checkmark-circle icon, large bold metric (`0`), label `Completed`.

### D. Action & Queue Workspace (2-Column Grid)
Two equal-width pure white (`#FFFFFF`) cards with soft ambient shadows (`0 8px 24px rgba(15, 23, 42, 0.04)`):
1. **Left Card — Find a student:**
   - Header with magnifying glass icon and bold title (`Find a student`).
   - Input label (`University ID or Patient Number`).
   - Horizontal input group: rounded text field with leading search icon and placeholder (`RU1234/14 or JUC-000001`), paired with a vibrant blue `Search` button with leading magnifying glass icon.
2. **Right Card — Waiting queue:**
   - Header with user-group icon, bold title (`Waiting queue`), and a soft gray circular count badge (`3`).
   - **Queue Item Row:**
     - Circular soft-blue monogram avatar (`AT`).
     - Patient details: Bold student name (`Almaz Tesfaye`) inline with blue patient ID (`JUC-000001`), and a second line with an alert-circle icon and chief complaint (`Fever and sore throat`).
     - Trailing actions: Soft amber rounded status pill (`WAITING`) and a clean outlined `Remove` button with a trash icon.[cite: 4]