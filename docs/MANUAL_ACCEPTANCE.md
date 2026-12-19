# Manual acceptance checklist (v2 release)

CI has covered the automated part (`QA_REPORT.md`, run 49979379837 on `62bc09a`). This list covers what
CI cannot: real devices, a real screen reader, and the owner's own judgement. None of it has been done yet.
Record a ✅/❌, the device, browser version and date, and a note against each line.

**Where to test.**
- Before merge: the protected preview (log in to Vercel first).
- After merge: `https://lohithkovuri.store`.
- Use a private window to see the first-visit intro; a normal window shows the returning-visitor path.

**Devices.** iPhone with current iOS Safari; a desktop with Chrome; a display 1920 px wide or wider
(2560 px if available).

## A. First visit and video autoplay

- [ ] **iPhone Safari, private tab, `/`.**
  - The walking film starts by itself without sound, and with no play button or black box.
  - The poster is visible straight away, not a blank screen.
- [ ] LOHITH rises behind him and never covers his face. The face looks natural: no warping, stretching or
  odd edges around the hair, hands or shoes.
- [ ] KOVURI appears at about 3 s and the three roles at about 3.4 s. Text is sharp, not part of the video.
- [ ] Phone portrait crop: he stays centred; the wordmark fits the width with nothing cut off.
- [ ] The film fades into "Who's visiting today?" with no jump, flash or blank frame.
- [ ] Desktop Chrome: same checks at 1440 px.
- [ ] Turn on **Low Power Mode** on the iPhone (iOS may block autoplay) and reload in a new private tab. The
  still frame and name reveal should appear within about 3.5 s, and the page should not get stuck.
- [ ] **Skip intro** works straight away. **Escape** (desktop) skips. **Replay intro** in the header plays it again.
- [ ] Open `/` again in the same tab: no film; the selector appears directly. In Safari's Web Inspector →
  Network, nothing is loaded from `/video/`.

## B. Reduced motion

- [ ] macOS (System Settings → Accessibility → Display → Reduce motion) or iOS (Settings → Accessibility →
  Motion → Reduce Motion), then load `/` in a private window:
  - no film plays and no video is downloaded;
  - the static composition and selector appear;
  - nothing slides or parallaxes.
- [ ] Each experience page is calm, and the visitor time dial still works without animation.

## C. The three experiences

- [ ] The selector shows exactly three options (Recruiter, Developer, Visitor). On the phone, all three fit
  the first screen without scrolling.
- [ ] **Recruiter (`/recruiter`).**
  - Experience, impact numbers and education are correct, and every number matches the resume.
  - Print preview looks clean.
- [ ] **Developer (`/developer`).**
  - Workspace, architecture, PipelineMedic incident (labelled "Simulation"), recovery paths and GitHub section.
  - Code shown matches the repository.
- [ ] **Visitor (`/visitor`).** The time dial and the five chapters read correctly, with no invented personal
  history.
- [ ] The AI Lab (`/explorer`) is still reachable from the menu and command menu, and agent runs play.
- [ ] **Switch experience** from the header works on every page; "Remember my choice" brings you back to it
  on the next visit and can be cleared.

## D. Keyboard navigation (desktop Chrome, no mouse)

- [ ] **Tab from the top.**
  - The skip link appears first; every control has a visible focus ring.
  - No focus gets trapped, except inside open dialogs.
- [ ] Selector: arrow keys move between the three portals and Enter opens one.
- [ ] **Ctrl+K** (Windows) and **Cmd+K** (Mac) open the command menu, including when pressed immediately after
  the page starts loading. Typing filters it, Enter navigates, and Escape closes it and returns focus.
- [ ] Ask Lohith opens from the header, Escape closes it, and focus returns to the button.
- [ ] The visitor time dial responds to arrow keys, Home and End.

## E. VoiceOver (iPhone, and macOS Safari if available)

- [ ] The home page reads "Lohith Kovuri" with the roles once; the moving letters are not read as separate
  words.
- [ ] "Skip intro" is announced as a button and works with a double-tap.
- [ ] The portals are announced as links with their titles and descriptions.
- [ ] Every experience page has one main heading, and the rotor's headings list is in a sensible order.
- [ ] Dialogs (Ask Lohith, command menu, Switch experience) announce themselves, keep VoiceOver inside, and
  return to the opener on close.
- [ ] Images have meaningful descriptions, and decorative art is skipped.

## F. Large displays (≥ 1920 px, ideally 2560 px)

- [ ] The intro film fills the stage without visible pixelation or letterbox gaps (the desktop encode is
  1600×900).
- [ ] The selector spans the width with no large empty areas; titles and calls to action are visible without
  scrolling.
- [ ] Every experience page's text width stays readable, with no lines running across the whole screen.

## G. Ask Lohith

- [ ] Opens from the header on every experience page and on the phone.
- [ ] Ask three questions:
  - "What does Lohith do at Uline?"
  - "Tell me about PipelineMedic"
  - one off-topic question.
  Answers come only from site facts, and the off-topic one is declined politely.
- [ ] The answer style matches the experience (recruiter: short and factual; developer: technical).
- [ ] With no API key configured, answers are labelled as local search, and no paid call is made.

## H. Command menu

- [ ] It lists the three experiences and the AI Lab, and every entry navigates to the right page.

## I. Resume download

- [ ] Recruiter "Resume" opens `/Lohith_Kovuri_Resume.pdf` on desktop and iPhone, and the file is the
  current resume.
- [ ] The header Resume link on the home page and the event page's "View Resume" open the same file.

## J. Contact links

- [ ] Email opens a new message to the address in `data/profile.ts`.
- [ ] LinkedIn and GitHub open the right profiles in a new tab.
- [ ] "Save contact" downloads `Lohith_Kovuri.vcf`, which imports into iPhone Contacts with the right name,
  email and phone.
- [ ] The visitor page's closing links work at phone width.

## K. Existing links and QR codes (after deploy)

- [ ] Scan the event QR (`/event/qr-event.svg`): it opens `/event?source=ai-event`.
- [ ] Open `/?careerfair=true` (printed career-fair codes): it lands on `/recruiter?careerfair=true` with
  the career-fair banner.
- [ ] Old bookmarks still load: `/event`, `/agent-hq`, `/agents`, `/resources`, `/playground/*`, and the four
  public project pages.

## Sign-off

| Area | Result | Device / browser | Date | Notes |
|---|---|---|---|---|
| A Intro / autoplay | | | | |
| B Reduced motion | | | | |
| C Experiences | | | | |
| D Keyboard | | | | |
| E VoiceOver | | | | |
| F Large display | | | | |
| G Ask Lohith | | | | |
| H Command menu | | | | |
| I Resume | | | | |
| J Contact | | | | |
| K Links / QR | | | | |
| PRISM candidate approved (`DEPLOYMENT_READINESS.md`) | | | | |
