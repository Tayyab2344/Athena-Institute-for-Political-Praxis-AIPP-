# AIPP Complete Website Redesign — Phase 1: Codebase Audit & Design Blueprint
**Athena Institute for Political Praxis (AIPP)**  
*Document Version: 1.0.0 — Comprehensive Architecture & Creative Direction Blueprint*

---

## Executive Summary

This blueprint establishes the architectural and creative foundation for the complete visual transformation of the **Athena Institute for Political Praxis (AIPP)** website. 

The objective is to establish an **international, cinematic, human-centered editorial digital presence** dedicated to **Modern Global Women's Leadership in Diplomacy, Policy, Research, and Strategic Action**. 

In strict adherence to project guidelines, this phase focuses exclusively on rigorous inspection, auditing, architectural synthesis, and design planning. **No production code or database schemas are destructively modified during this phase.**

---

## 1. Creative Direction & Brand Identity

### 1.1 The Creative Concept: Modern Global Women's Leadership
AIPP stands at the intersection of rigorous empirical policy scholarship, high-stakes multilateral diplomacy, crisis negotiation simulations, and decisive public advocacy. The visual experience must communicate the gravity, intellectual depth, and commanding authority of a premier international policy institute (comparable to Chatham House, Brookings, or the Council on Foreign Relations), infused with a cinematic, editorial focus on women in statecraft.

- **Human-Centered & Cinematic**: Emphasizing real, documentary-style, photojournalistic imagery of women diplomats, scholars, delegates, and strategists in action—at conference tables, negotiation chambers, press briefings, and research archives.
- **Editorial Sophistication**: Large, graceful Cormorant Garamond display headlines paired with disciplined, contemporary Manrope grotesque sans-serif for interface and body copy.
- **Asymmetrical & Dynamic**: Breaking away from generic symmetric NGO three-column cards and corporate SaaS patterns in favor of asymmetric editorial layouts, 50/50 dual-tempo stages, hairline gold architectural dividers, and subtle parallax depth.
- **Visual Purity & Imagery Rule**: **All public-facing human imagery features women exclusively.** No male diplomats, politicians, speakers, or prominent mixed-gender groups appear across the public platform.

### 1.2 Brand Identity & Palette Tokens
The redesign preserves the iconic AIPP brand identity and logo while harmonizing all tokens into a unified, authoritative design system:

| Token Name | Hex Code | Visual Role & Application |
| :--- | :--- | :--- |
| **Deep Navy** | `#0D2C49` | Primary institutional brand canvas, major headlines, hero backgrounds, primary CTAs |
| **Dark Navy** | `#081D2E` | Deepest atmospheric background, contrast sections, navigation backdrop, sticky stages |
| **Slate Navy** | `#243748` | Secondary surfaces, borders on dark canvas, card borders, architectural grid lines |
| **Muted Gold** | `#B09C4B` | Primary accent, focal highlights, active navigation pips, numeral markers, citations |
| **Off White** | `#F7F7F7` | Light section backgrounds, editorial reading canvases, paper card surfaces |
| **White** | `#FFFFFF` | Pure white text on navy, clean research library cards, form input backgrounds |
| **Muted Text** | `#64717C` | Subtitles, abstracts, metadata, captions, timestamps, secondary navigation |
| **Hairline Border** | `#D9DEE2` | Light theme hairline dividers, subtle academic framing, table rules |

### 1.3 Typography System
- **Display & Headings**: `Cormorant Garamond` (Weights: 300 Light, 400 Regular, 500 Medium, 600 SemiBold; Normal & Italic).
  - Used for Display statements, Section Titles (H1, H2, H3), blockquotes, and narrative pull quotes.
- **Interface, Navigation & Body**: `Manrope` (Weights: 300 Light, 400 Regular, 500 Medium, 600 SemiBold, 700 Bold).
  - Used for body paragraphs, metadata, buttons, badges, table cells, form labels, and navigation menus.
- **Elimination of Legacy Fonts**: Both `Playfair Display` and `Plus Jakarta Sans` are phased out to ensure a cohesive, unified two-font family across desktop and mobile.

---

## 2. Complete Existing Codebase Audit

### 2.1 Framework & Core Architecture
- **Next.js Version**: `16.3.3` (App Router enabled, Turbopack builder).
- **React Version**: `19.2.8` with React DOM `19.2.8`.
- **TypeScript**: `5.x` with strict type-checking enabled.
- **Styling Architecture**: Tailwind CSS `v4.x` via `@tailwindcss/postcss` with native `@theme` directives in `src/app/globals.css`.
- **Utility Libraries**: `clsx` (v2.1.1), `tailwind-merge` (v3.6.0), `lucide-react` (v1.34.0), `zod` (v4.4.3).
- **Build Status**: Verified — `npm run build` compiles 19 static/dynamic routes in ~120s with zero TypeScript or syntax errors.

### 2.2 Database & Data Access Layer
- **ORM**: Prisma `v6.4.0` (`@prisma/client` and `prisma` CLI).
- **Datasource**: PostgreSQL (`DATABASE_URL`).
- **Data Models**:
  1. `Publication`: Core scholarly output with title, slug, abstract, description, type (`RESEARCH_PAPER`, `JOURNAL`, `POLICY_BRIEF`, `REPORT`), status (`DRAFT`, `UNDER_REVIEW`, `APPROVED`, `PUBLISHED`, `ARCHIVED`), publicationDate, coverImageUrl, pdfUrl, pdfFileName, pdfFileSize, pdfMimeType, doi, downloadCount.
  2. `Author`: Diplomatic scholars and fellows with name, slug, biography, affiliation, position, photoUrl, email.
  3. `PublicationAuthor`: Many-to-many junction with explicit `order` index.
  4. `Category`: Research domains with name, slug, description.
  5. `Tag` & `PublicationTag`: Taxonomic tags.
  6. `Journal`: Institutional academic journals with title, slug, description, coverImageUrl.
  7. `JournalIssue`: Specific issues with volume, issue number, publication date, PDF URL, and linked publications.

### 2.3 Existing Component Inventory & Assessment
The codebase contains 58 active component files across `src/components/` and `src/app/`. They are categorized below:

```
┌────────────────────────────────────────────────────────────────────────┐
│ COMPONENT CLASSIFICATION MATRIX                                        │
├───────────────┬────────────────────────────────────────────────────────┤
│ Status        │ Target Components                                      │
├───────────────┼────────────────────────────────────────────────────────┤
│ KEEP          │ lib/prisma.ts, lib/cn.ts, lib/validations/*,           │
│               │ types/index.ts, app/api/* routes                       │
├───────────────┼────────────────────────────────────────────────────────┤
│ REFACTOR      │ Navbar.tsx, Footer.tsx, Container.tsx, Heading.tsx,    │
│               │ ContactModal.tsx, PublicationModal.tsx,                │
│               │ PerspectiveModal.tsx, ResearchLibrary, Detail views    │
├───────────────┼────────────────────────────────────────────────────────┤
│ REPLACE       │ Hero.tsx, IntroSection.tsx, InsightsSection.tsx,       │
│               │ Button.tsx (pill style), Badge.tsx,                    │
│               │ StrategicActionSection.tsx, ScrollStorySection.tsx     │
├───────────────┼────────────────────────────────────────────────────────┤
│ REMOVE / CLEAN│ offer.css (duplicate tokens), dead mock scripts,       │
│               │ unused font declarations in layout.tsx                 │
└───────────────┴────────────────────────────────────────────────────────┘
```

#### Detailed Justification:
1. **KEEP**:
   - `src/lib/prisma.ts`: Clean singleton pattern for PrismaClient prevents pool exhaustion in development.
   - `src/lib/validations/publication.ts`: Zod schema validates all incoming payload data for publications, journals, and authors.
   - `src/app/api/*`: Endpoints are fully backward-compatible with the frontend and admin CMS.
2. **REFACTOR**:
   - `src/components/layout/Navbar.tsx`: Currently has working mega-menu and mobile drawer logic, but typography and styling need full alignment with the new Cormorant/Manrope token system.
   - `src/components/layout/Footer.tsx`: Has the impressive AIPP watermark and quick navigation links, but needs unified palette tokens (`#081D2E`, `#B09C4B`, `#F7F7F7`).
   - `src/app/research/page.tsx` & `src/app/research/[slug]/page.tsx`: Full dynamic search/filtering/pagination and detail rendering works well, but visual styling is too generic.
3. **REPLACE**:
   - `Button.tsx` & `Badge.tsx`: Currently enforce aggressive pill (`rounded-full`) shapes and standard SaaS drop shadows. They will be replaced with architectural, editorial button styles featuring crisp corners or subtle 2px radii, refined borders, and gold hover rules.
   - Legacy sections (`Hero.tsx`, `IntroSection.tsx`, `InsightsSection.tsx`): Redundant early prototypes that conflict with the new cinematic components.
4. **REMOVE**:
   - `src/app/what-we-offer/offer.css`: Over 800 lines of custom CSS that bypasses Tailwind and hardcodes conflicting font variables.

---

## 3. Existing Route & Page Inventory

| Route | Purpose | Current Data Source | Current Visual Deficiencies | Redesign Plan |
| :--- | :--- | :--- | :--- | :--- |
| `/` | Institutional Homepage | `mockData.ts` (Static) | Color fragmentation; hardcoded mock stats; needs cohesive cinematic pacing | Full section-by-section rebuild following editorial pacing |
| `/about` | Institutional Profile & Leadership | `aboutData.ts` (Static) | Standard cards; generic corporate layout; stock imagery | Asymmetrical photojournalistic layout; leadership dossiers |
| `/what-we-offer` | Three Pillars Ecosystem Overview | `offerData.ts` (Static) | Tabbed interface feels like software pricing/features | Architectural continuum; pipeline diagram; executive briefs |
| `/what-we-offer/research-policy-innovation` | Pillar 1: Research & Policy | `offerData.ts` (Static) | Dense text blocks; conflicting CSS variables | Interactive policy briefing room; research capability index |
| `/what-we-offer/strategic-action-simulation` | Pillar 2: Strategic Action | `offerData.ts` (Static) | Scenario sandbox uses basic HTML form elements | Situational briefing theater; crisis simulation lab interface |
| `/what-we-offer/communications-public-advocacy` | Pillar 3: Public Advocacy | `offerData.ts` (Static) | Expanding rings visual needs refined typography | World stage photo-documentary; syndicated editorial wall |
| `/research` | Public Research Library | `/api/publications`, `/api/categories` | Generic e-commerce/resource filter styling | Scholarly monograph archive; academic typology tabs |
| `/research/[slug]` | Publication Detail & Citation | `/api/publications/[slug]` | Generic blog post layout; lacks academic gravitas | Monograph page; DOI banner; citation copy drawer; PDF preview |
| `/journals` | Institutional Journal Series | `/api/journals` | Basic card grid; lacks archival prestige | Foreign Affairs / Cambridge style volume showcase |
| `/journals/[slug]` | Journal Issue Table of Contents | `/api/journals` | Simple publication list | Journal issue folio; editorial forward; article TOC |
| `/admin/publications` | Publications Management | `/api/publications?admin=true` | Functional CMS table, needs styling alignment | Refined administrative workspace matching brand theme |
| `/admin/publications/new` | Publication Creation | API Form Submission | Functional form, needs token harmonization | Streamlined editorial submission workspace |
| `/admin/publications/[id]/edit` | Publication Editor | API Form Submission | Functional form, needs token harmonization | Monograph revision editor with PDF attachment tools |
| `/admin/journals` | Journal & Issue Management | `/api/journals` | Basic issue creation form | Academic volume management dashboard |

---

## 4. Proposed Information Architecture & Master Sitemap

The redesign preserves all existing public and admin URLs while establishing clear, intuitive paths for diplomacy practitioners, researchers, prospective fellows, and institutional partners:

```mermaid
flowchart TD
    Root["AIPP Global Platform (aipp-institute.org)"]
    
    Root --> Home["/ (Homepage)"]
    Root --> About["/about (About AIPP)"]
    Root --> Offer["/what-we-offer (What We Offer Overview)"]
    Root --> Research["/research (Research & Publications)"]
    Root --> Journals["/journals (Policy Journals Archive)"]
    Root --> Admin["/admin (Administrative CMS)"]
    
    Offer --> OfferPillar1["/what-we-offer/research-policy-innovation"]
    Offer --> OfferPillar2["/what-we-offer/strategic-action-simulation"]
    Offer --> OfferPillar3["/what-we-offer/communications-public-advocacy"]
    
    Research --> ResearchDetail["/research/:slug (Monograph / Paper View)"]
    Journals --> JournalDetail["/journals/:slug (Journal Volume & Issue View)"]
    
    Home -.-> ProgramsSection["/#programs (Strategic Initiatives)"]
    Home -.-> PerspectivesSection["/#perspectives (Voices & Perspectives)"]
    Home -.-> GetInvolvedSection["/#get-involved (Participation Pathways)"]
    Home -.-> ConnectSection["/#contact (Direct Inquiries)"]
    
    Admin --> AdminPubs["/admin/publications"]
    Admin --> AdminNewPub["/admin/publications/new"]
    Admin --> AdminEditPub["/admin/publications/:id/edit"]
    Admin --> AdminJournals["/admin/journals"]
```

### URL Preservation & Routing Guarantee
No URLs are broken. In-page anchors (`/#programs`, `/#perspectives`, `/#get-involved`, `/#contact`) serve both as on-page anchors from the homepage and cross-page anchor links from any internal route.

---

## 5. Comprehensive Design System Specification

### 5.1 Color Tokens & Semantic Mappings
```css
:root {
  /* Brand Primitive Colors */
  --aipp-navy-deep:     #0D2C49;
  --aipp-navy-dark:     #081D2E;
  --aipp-navy-slate:    #243748;
  --aipp-gold-muted:    #B09C4B;
  --aipp-offwhite:      #F7F7F7;
  --aipp-white:         #FFFFFF;
  --aipp-text-muted:    #64717C;
  --aipp-border:        #D9DEE2;
  --aipp-border-dark:   rgba(255, 255, 255, 0.12);

  /* Semantic UI Tokens */
  --color-canvas-light: var(--aipp-offwhite);
  --color-canvas-dark:  var(--aipp-navy-dark);
  --color-surface-light:var(--aipp-white);
  --color-surface-dark: var(--aipp-navy-deep);
  --color-text-main:    var(--aipp-navy-dark);
  --color-text-muted:   var(--aipp-text-muted);
  --color-text-light:   var(--aipp-white);
  --color-accent:       var(--aipp-gold-muted);
  --color-border-subtle:var(--aipp-border);
}
```

### 5.2 Typography Scale & Optical Metrics
| Style Token | Font Family | Size (Desktop) | Size (Mobile) | Line Height | Tracking | Weight |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `type-display-hero` | Cormorant Garamond | 4.75rem (76px) | 2.5rem (40px) | 1.02 | `-0.02em` | 400 Regular / Italic |
| `type-h1-editorial` | Cormorant Garamond | 3.5rem (56px) | 2.125rem (34px) | 1.08 | `-0.015em`| 400 Regular |
| `type-h2-editorial` | Cormorant Garamond | 2.5rem (40px) | 1.75rem (28px) | 1.14 | `-0.01em` | 500 Medium |
| `type-h3-editorial` | Cormorant Garamond | 1.75rem (28px) | 1.375rem (22px) | 1.20 | `0` | 500 Medium |
| `type-h4-subheading`| Manrope | 1.125rem (18px) | 1.0rem (16px) | 1.40 | `0.02em` | 600 SemiBold |
| `type-body-lead` | Manrope | 1.125rem (18px) | 1.0rem (16px) | 1.68 | `0` | 300 Light |
| `type-body-base` | Manrope | 0.9375rem (15px)| 0.875rem (14px)| 1.65 | `0` | 400 Regular |
| `type-caption` | Manrope | 0.8125rem (13px)| 0.75rem (12px) | 1.50 | `0.04em` | 500 Medium |
| `type-eyebrow` | Manrope | 0.6875rem (11px)| 0.625rem (10px)| 1.20 | `0.22em` | 700 Bold (All Caps) |

### 5.3 Spacing, Grid & Container Architecture
- **Max Width Containers**:
  - `Container.wide`: `max-w-[1360px]` with `px-4 sm:px-6 lg:px-12` (Main layouts, headers, hero).
  - `Container.prose`: `max-w-[840px]` (Policy monographs, about narrative, journal TOC).
  - `Container.full`: `w-full px-0` (Full-bleed photographic stages, split journeys).
- **Asymmetrical Column Systems**:
  - 12-column grid with deliberate ratio splits: `5:7` (Visual : Narrative), `4:8` (Sticky Table of Contents : Content Stream), and `7:5` (Command Sandbox : Analysis).
- **Borders & Dividers**:
  - Strict 1px hairline rules (`#D9DEE2` on light, `rgba(255,255,255,0.12)` on dark).
  - Centered section dividers featuring micro-pills with pulsating gold indicator pips.
- **Card Styling Principle**:
  - **No excessive border radii**: Max `rounded-none` or subtle `rounded-sm` (2px to 4px) for cards, reinforcing architectural discipline rather than mobile app aesthetics.
  - Deep subtle shadows (`box-shadow: 0 20px 50px rgba(8, 29, 46, 0.08)`).

---

## 6. Homepage Section-by-Section Blueprint

```
┌────────────────────────────────────────────────────────────────────────┐
│ HOMEPAGE EDITORIAL PACING SEQUENCE                                     │
├──────┬──────────────────────────────┬──────────────┬───────────────────┤
│ Sec  │ Section Title & Theme        │ Canvas Tone  │ Key Visual Focus  │
├──────┼──────────────────────────────┼──────────────┼───────────────────┤
│ 01   │ Cinematic Hero Stage         │ Deep Navy    │ Full-bleed photo  │
│ 02   │ Ideas to Influence Narrative │ Dark Navy    │ Sticky dual-tempo │
│ 03   │ What We Offer: Core Pillars  │ Dark Navy    │ Panoramic summit  │
│ 04   │ Empirical Research Showcase  │ Off-White    │ Scholarly monographs│
│ 05   │ Strategic Initiatives Stage  │ Warm Greige  │ 50/50 split auto  │
│ 06   │ Voices & Perspectives        │ Off-White    │ Diplomatic portraits│
│ 07   │ Participation Pathways       │ Pure White   │ 3-way stage hover │
│ 08   │ Connect With AIPP            │ Dark Navy    │ Diplomatic inquiry│
│ 09   │ Institutional Signature Foot │ Dark Navy    │ Athena watermark  │
└──────┴──────────────────────────────┴──────────────┴───────────────────┘
```

### Detailed Section Specifications:

#### Section 01: Cinematic Hero Stage
- **Purpose**: Instantly position AIPP as a premier international diplomatic institute led by women.
- **Visual Concept**: Full-bleed cinematic photograph of a female diplomat reviewing bilateral accords in an executive diplomatic chamber (`/hero-diplomat.jpg`).
- **Typography**: Display headline: *"Women shaping the conversations that shape our world."* with italicized serif emphasis on *"conversations"*.
- **Interaction**: Parallax mouse-tracking or scroll-driven subtle scale (`1.0` to `1.04`), animated entrance for title lines with staggered cubic-bezier transitions.
- **Mobile Adaptation**: Stacks cleanly with high-contrast gradient scrim ensuring text remains 100% legible over imagery.

#### Section 02: Ideas to Influence Narrative (Sticky Scroll)
- **Purpose**: Articulate AIPP’s core mission and philosophy—how empirical research transforms into strategic multilateral action and public influence.
- **Visual Concept**: Sticky left-column editorial statement with animated active step indicators (01 Research, 02 Strategy, 03 Influence) synchronized to right-column floating trajectory cards with 45-degree architectural vector linework.
- **Interaction**: Scroll-driven sticky pin on desktop (`h-[210vh]` scroll track); natural stack on mobile devices.

#### Section 03: What We Offer (Core Pillars)
- **Purpose**: Showcase the three foundational pillars of the institute.
- **Visual Concept**: Fixed-viewport background photograph of an international women's diplomatic summit (`/offer-women-summit.jpg`) beneath an architectural 3-column card frame.
- **Layout**: 3 distinct cards representing:
  1. *Research & Policy Innovation* (Knowledge that informs action)
  2. *Strategic Action & Simulation* (Ideas put into practice)
  3. *Communications & Public Advocacy* (Voices brought into public dialogue)
- **Interaction**: Ambient card elevation, glowing gold top border on hover, direct deep links to dedicated pillar pages.

#### Section 04: Empirical Research Showcase
- **Purpose**: Establish academic rigour and scholarly authority.
- **Visual Concept**: Warm ivory/off-white reading room ambiance. Featured publication showcase with live category switching and an interactive modal preview.
- **Interaction**: Crossfading publication cover stage, category filter tabs, DOI citation link, direct PDF download trigger.

#### Section 05: Strategic Initiatives & Programs Stage
- **Purpose**: Highlight active fellowships, diplomatic crisis simulations, and summit series.
- **Visual Concept**: 50/50 dual-stage split. Left: High-resolution visual stage with smooth image crossfades. Right: Vertical initiative navigator with auto-advancing progress timers, location metadata (Geneva, Washington, Nairobi), and date stamps.
- **Interaction**: Interactive click-to-view, hover-pause auto-rotation, full reduced-motion accessibility support.

#### Section 06: Voices & Perspectives
- **Purpose**: Center individual women leaders, fellows, and ambassadors through first-person policy insights.
- **Visual Concept**: Editorial portrait stage with gold accent borders paired with an excerpt quotation in Cormorant Garamond.
- **Interaction**: Perspective selector pills with active timer indicator; click opens the complete analytical perspective modal.

#### Section 07: Participation Pathways (Get Involved)
- **Purpose**: Clear, dignified onboarding pathways for prospective contributors, fellows, volunteers, and institutional partners.
- **Visual Concept**: Interactive 3-row accordion/hover stage (01 Contribute, 02 Volunteer, 03 Collaborate). Hovering a row dynamically updates the left-hand cinematic photography stage.
- **Interaction**: Direct button action pre-populates the inquiry type in the Contact Modal or navigates to Section 08.

#### Section 08: Connect With AIPP
- **Purpose**: Direct, accessible institutional correspondence channel.
- **Visual Concept**: Deep navy canvas with subtle gold blur vignette. Left: Institutional address and diplomatic statement. Right: Sleek contact form with email, pathway selector, and message fields.
- **Interaction**: Real-time form validation with client-side fallback to direct `mailto:` handler.

#### Section 09: Institutional Signature Footer
- **Purpose**: Permanent, authoritative institutional foundation.
- **Visual Concept**: Deep navy background featuring a giant, low-contrast `ATHENA PRAXIS` watermark in Cormorant Garamond; quick navigation hierarchy, pillar index, and smooth Back-to-Top trigger.

---

## 7. Internal Page Design Blueprints

### 7.1 About AIPP (`/about`)
- **Theme**: *The Authority of Presence.*
- **Visual Concept**: Photojournalistic narrative detailing the institute’s genesis, governance, and mission.
- **Layout**: 
  - Asymmetric Hero with floating metadata tag (*"Non-partisan. Multilateral. Empirical."*).
  - "Who We Are" dual-spread with full-height portrait of delegates in session.
  - "The Five-Phase Praxis Method": Horizontal numerical progression from Research to Dialogue, Strategy, Action, and Impact.
  - Leadership Roster: Diplomatic dossiers of Council Fellows and Directors, formatted with bio summaries, focus domains, and high-contrast black-and-white portraits.

### 7.2 What We Offer: Ecosystem Overview (`/what-we-offer`)
- **Theme**: *The Strategic Continuum.*
- **Visual Concept**: An architectural pipeline showing how raw field research feeds into crisis simulations, which in turn fuels multilateral public advocacy.
- **Layout**: Sticky pillar switcher header, detailed capability matrices, institutional case studies, and partnership callouts.

### 7.3 Pillar 1: Research & Policy Innovation (`/what-we-offer/research-policy-innovation`)
- **Theme**: *Knowledge That Informs Action.*
- **Visual Concept**: Scholarly briefing room aesthetic.
- **Key Feature**: **Interactive Policy Document Viewer** — A simulated classified policy brief where users can toggle between executive summary, empirical datasets, and actionable recommendations.

### 7.4 Pillar 2: Strategic Action & Simulation (`/what-we-offer/strategic-action-simulation`)
- **Theme**: *Prepare for Complexity Before It Arrives.*
- **Visual Concept**: Diplomatic war room / situational briefing theater.
- **Key Feature**: **Scenario Planning Sandbox** — An interactive decision-tree simulator illustrating how multilateral negotiations unfold under crisis conditions (e.g. Maritime Strait Access, Transboundary Water Rights).

### 7.5 Pillar 3: Communications & Public Advocacy (`/what-we-offer/communications-public-advocacy`)
- **Theme**: *A World Shaped by Women's Voices.*
- **Visual Concept**: Media briefing pavilion and keynote stage.
- **Key Feature**: **Public Voice Wall** — High-impact pull quotes, syndicated opinion editorials, and video keynote transcripts from international summits.

### 7.6 Research Library & Publication Detail (`/research` & `/research/[slug]`)
- **Research Library**: Clean, academic catalog with faceted filtering by Publication Type, Thematic Domain, Year, and Full-Text Search.
- **Publication Detail View**: Formatted like a high-level Oxford/Cambridge monograph:
  - Header: Title, Authors with academic affiliations, Publication Date, DOI with direct link, Download metrics.
  - Action Bar: Download PDF (triggers backend increment), Copy Formatted APA/Chicago Citation, Share.
  - Body: Executive Abstract, Policy Implications, Keywords, Table of Contents, Related Publications.

### 7.7 Policy Journals & Volume Detail (`/journals` & `/journals/[slug]`)
- **Journals Archive**: Dedicated quarterly publication series with archival volume covers, ISSN numbers, and editorial board acknowledgments.
- **Journal Issue View**: Full Table of Contents with page references, author listings, and bundled issue download.

---

## 8. Navigation & Mega-Menu Specification

### 8.1 Desktop Navigation Bar
- **Positioning**: Fixed top bar with dynamic backdrop blur (`backdrop-blur-md`) and border transition on scroll (`> 40px`).
- **Brand Mark**: Clean circular monogram `A` in muted gold next to `AIPP / Political Praxis`.
- **Top-Level Links**:
  1. `About` (`/about`)
  2. `What We Offer` (Mega-Menu Trigger with hover intent and chevron indicator)
  3. `Research` (`/research`)
  4. `Journals` (`/journals`)
  5. `Programs` (`/#programs`)
  6. `Perspectives` (`/#perspectives`)
  7. `Get Involved` (`/#get-involved`)
- **Direct Action**: `Contact Us` button (opens global modal or smooth scrolls to footer contact).

### 8.2 Desktop "What We Offer" Mega-Menu
A 3-column architectural panel unfolding smoothly below the navigation bar:
- **Column 1: Research & Policy Innovation**: Short description, core capabilities list (Policy Briefs, Empirical Audits), direct link to `/what-we-offer/research-policy-innovation`.
- **Column 2: Strategic Action & Simulation**: Short description, core capabilities (Crisis Labs, Treaty Negotiations), direct link to `/what-we-offer/strategic-action-simulation`.
- **Column 3: Communications & Public Advocacy**: Short description, core capabilities (Global Press Summits, Editorial Syndication), direct link to `/what-we-offer/communications-public-advocacy`.
- **Bottom Bar**: Link to complete ecosystem overview (`/what-we-offer`) with right-arrow indicator.

### 8.3 Mobile Navigation Drawer
- Fullscreen slide-over panel with body scroll lock and `Escape` key capture.
- Large touch targets (minimum 48px height) in Cormorant Garamond (`text-2xl`).
- Collapsible Accordion for "What We Offer" sub-items.
- Direct contact CTA button fixed at bottom of drawer.

---

## 9. Backend Preservation Plan & Security Audit

### 9.1 Absolute Preservation Boundaries
1. **Prisma Models & Schema**: Zero destructive changes to `prisma/schema.prisma`.
2. **API Endpoint Contracts**: All query parameters (`page`, `limit`, `type`, `category`, `year`, `search`, `admin`) and JSON payload shapes must remain 100% backward-compatible.
3. **Database Records**: No drops, truncates, or resets of existing database tables.
4. **Local Upload Storage**: Preserve `/public/uploads/` path structure for existing and new PDFs/covers.

### 9.2 Identified Backend Vulnerabilities & Recommendations
During the codebase audit, several critical backend concerns were identified that must be addressed during implementation:

1. **Unauthenticated Admin & Mutation APIs**:
   - *Vulnerability*: `/api/publications`, `/api/journals`, `/api/categories`, and `/api/authors` accept `POST`, `PUT`, and `DELETE` requests without verifying admin session credentials or API keys.
   - *Risk*: Unauthorized actors could delete or modify publications.
   - *Actionable Solution*: Implement session middleware (NextAuth / JWT / Secret Header check) before allowing mutations.
2. **`?admin=true` Parameter Exposure**:
   - *Vulnerability*: Passing `?admin=true` in the query string bypasses the `status === PUBLISHED` filter.
   - *Actionable Solution*: Enforce server-side session authentication before granting access to drafts or archived records.
3. **Local Filesystem Upload Ephemerality**:
   - *Vulnerability*: `/api/upload` writes files to `process.cwd()/public/uploads/`.
   - *Risk*: In standard cloud container deployments (e.g. Vercel or AWS Lambda), local storage is ephemeral and files will disappear on redeployment.
   - *Actionable Solution*: Retain local uploads for development while introducing an abstract storage adapter (S3 / Cloudflare R2) for production.

---

## 10. Content Integrity & Verification Protocol

In strict compliance with editorial guidelines, all content must be validated against real institutional data:

### Flagged Mock Data for Institutional Verification:
1. **Statistics in `mockData.ts`**:
   - `42% Increased Participation`
   - `150+ Policy Publications`
   - `38 Nations Represented`
   - *Status*: Flagged as placeholder estimates. Must be replaced with verified institutional metrics or reframed as qualitative achievements.
2. **Names & Diplomatic Personas**:
   - `Ambassador Elena Vance` (Appears in intro caption)
   - `Dr. Amara Sterling` & `Ambassador Miriam Chen` (Appear in publication authors and leadership)
   - `Sophia Al-Mansoor` (Appears in leadership)
   - *Status*: Flagged for institutional verification. If these represent illustrative advisory personas, they should be validated or replaced with actual AIPP fellows.
3. **Dynamic Database Priming**:
   - The homepage research section currently reads from hardcoded `PUBLICATIONS_DATA`. The redesign will query real published database records via `/api/publications?limit=6`, falling back gracefully to validated mock entries only when the database is empty.

---

## 11. Multi-Device Responsive Design Strategy

The website is engineered across 12 specific viewport breakpoints:

| Breakpoint | Target Devices | Layout Adaptation Strategy |
| :--- | :--- | :--- |
| **320px – 360px** | Compact smartphones (iPhone SE, Galaxy A) | Single-column fluid; font scale compressed; padding reduced to 16px; 44px minimum touch targets |
| **390px – 430px** | Modern standard smartphones (iPhone 14/15/16, Pixel) | Full-bleed hero visuals; staggered title cards; natural vertical scrolling for sticky journeys |
| **640px (sm)** | Large phones / small phablets | 2-column card layouts where applicable; refined typography scales |
| **768px (md)** | Tablets in portrait (iPad Mini, iPad 10.2) | 2-column editorial grids; introduction of side-by-side author metadata |
| **1024px (lg)** | Tablets in landscape / Small laptops | Activation of sticky scrolling engines (`lg:sticky`); desktop mega-menu active; 50/50 dual-stage splits |
| **1280px (xl)** | Standard desktop monitors / MacBooks | Full 12-column asymmetric grids; expansive editorial whitespace; high-definition typography kerning |
| **1440px – 1728px** | Large desktop displays / MacBook Pro 16" | Container constrained to `1360px` max-width; balanced margins; enhanced parallax depth |
| **1920px – 2560px** | Ultra-wide displays & 4K workstations | Centered high-density layout; backdrop gradient vignette confinement; ultra-crisp SVG linework |

---

## 12. Implementation Sequence & Phasing Roadmap

```mermaid
gantt
    title AIPP Redesign Implementation Sequence
    dateFormat  YYYY-MM-DD
    section Phase 1: Blueprint
    Audit & System Architecture     :done,    p1a, 2026-11-09, 1d
    Design System Specification     :done,    p1b, 2026-11-09, 1d
    section Phase 2: Design Tokens
    globals.css & Theme Tokens      :active,  p2a, 2026-11-10, 1d
    Cormorant & Manrope Typography  :         p2b, 2026-11-10, 1d
    Shared UI Primitives (Button, etc):       p2c, 2026-11-11, 1d
    section Phase 3: Core Layouts
    Navbar & Mega-Menu Refactor     :         p3a, 2026-11-11, 1d
    Institutional Signature Footer  :         p3b, 2026-11-12, 1d
    section Phase 4: Homepage Rebuild
    Cinematic Hero Stage            :         p4a, 2026-11-12, 1d
    Ideas-to-Influence & Pillars    :         p4b, 2026-11-13, 1d
    Research & Programs Stages      :         p4c, 2026-11-14, 1d
    Voices, Pathways & Connect      :         p4d, 2026-11-15, 1d
    section Phase 5: Internal Pages
    About & What We Offer Pillars   :         p5a, 2026-11-16, 2d
    Research Library & Monograph    :         p5b, 2026-11-18, 2d
    Journals & Volume TOC           :         p5c, 2026-11-20, 1d
    section Phase 6: Polish & QA
    Responsive & Accessibility QA   :         p6a, 2026-11-21, 2d
    Production Build & Deployment   :         p6b, 2026-11-23, 1d
```

---

## 13. Identified Risks & Mitigation Strategies

| Risk Factor | Impact | Mitigation Strategy |
| :--- | :--- | :--- |
| **CSS Token Collision** | Layout glitches caused by legacy `offer.css` conflicting with Tailwind v4 `@theme`. | Systematically deprecate `offer.css` and migrate all rules into standard Tailwind v4 theme utility classes. |
| **Image Aspect Distortion** | Human imagery appearing stretched or misaligned across unexpected screen ratios. | Use Next.js `<Image fill sizes="..." />` with strict CSS `object-fit: cover` and calibrated `object-position` focal coordinates. |
| **Mobile Scroll Jank** | Complex sticky scroll engines (`lg:h-[210vh]`) causing stutter on mobile Safari. | Enforce native flex/block column flow below `1024px`, activating sticky layout only on `lg:` screens. |
| **Empty Database State** | First-time visitors seeing blank research lists before CMS records are seeded. | Implement elegant empty-state illustrations paired with graceful hydration fallbacks. |
| **Authentication Vulnerability** | Unprotected administrative endpoints allowing unauthorized data modification. | Add route middleware and environment-based secret token protection for all `POST`/`PUT`/`DELETE` API requests. |

---
*End of Blueprint. Ready for execution in Phase 2.*

