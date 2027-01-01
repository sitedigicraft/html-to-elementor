---
name: html-to-elementor
description: Convert an HTML design, landing page, Claude-made mockup or live URL into a real, editable WordPress Elementor page built from native containers and widgets, then prove the match with measurements at desktop, tablet and phone width. Use this whenever someone wants HTML to Elementor, "put this design in WordPress", a Claude design or artifact turned into an Elementor page or template JSON, a static site rebuilt in Elementor, a Figma-exported HTML page moved into WordPress, or an Elementor page that does not match its mockup, even if they never say "convert".
---

# HTML to Elementor

The goal is a page the site owner can edit by clicking on it, and that looks like the design. Pasting the design into one HTML widget looks right but cannot be edited, and rebuilding it by eye drifts. So the scripts measure the design in a real browser at three widths, write native Elementor settings, and then measure the result.

Scripts are in `scripts/` next to this file. They need Node 22+, Chrome (or Edge/Chromium), and WP-CLI for publishing. Nothing is installed from npm.

## Workflow

### 1. Get a clean design
One HTML file or URL. If you are creating the design yourself, read `references/design-rules.md` first: a few choices make the Elementor page much easier to edit.

Ask what you cannot work out: which WordPress site, a new page or an existing one, and which form plugin they use if the design has a form.

### 2. Convert
```bash
node scripts/convert.mjs design.html --out build
```
| Option | Use it when |
|---|---|
| `--select "main"` | The site already has an Elementor header and footer, so only the middle is needed |
| `--form-shortcode '[contact-form-7 id="12"]'` | The design has a form. A copied HTML form cannot send mail |

Read every line of the output. Lines starting with `!` are things a person has to decide. `build/report.json` has the full list, plus fonts, colours and images.

### 3. Publish as a draft
Run this from the WordPress folder, on the server or on a local site. Start with `dry-run`: it checks every setting against the controls of the Elementor version that is installed there, and changes nothing.

```bash
wp eval-file publish.php build/template.json dry-run --user=1
wp eval-file publish.php build/template.json title="Home" --user=1            # new draft
wp eval-file publish.php build/template.json page=42 --user=1                 # replace page 42
wp eval-file publish.php restore=42 --user=1                                  # undo
```
- Replacing a live page changes what visitors see straight away. Get a clear yes for that page first. The script saves a backup and refuses to continue if it cannot.
- Use `template=elementor_header_footer` with `--select main` to keep the theme's header and footer.
- On a remote site, copy `publish.php`, `build/template.json` and any local images to the server, outside the public web folder. Image paths inside the template must exist there. Delete the copies afterwards.
- No WP-CLI? Upload `build/template.json` in WordPress under Templates > Saved Templates > Import. This skips the check, the image import and the backup, so say so.

### 4. Measure the result
```bash
wp eval-file publish.php snapshot=42 out=build/page.html --user=1    # works on drafts
node scripts/compare.mjs build build/page.html                       # or the public URL
```
Then open all three `build/compare-*.png` files and look at them. The numbers catch moved text, but only your eyes catch a wrong crop or an ugly line break.

| Number | Meaning | Aim |
|---|---|---|
| text kept | Every word of the design is on the page | 100% |
| in place | Text within 8 px sideways and 24 px down of the design | 95%+ |
| styles | Same font, size, weight and colour | 95%+ |
| visual | Share of 16 px tiles with the same colour | 85%+; a shift of a few pixels lowers it |

Fix what is off, then convert, publish and compare again. `compare.json` lists each moved text with its offset. The first text that is off usually explains everything below it. See `references/troubleshooting.md`.

### 5. Hand over
Tell the person, in plain words:
- the edit link, and whether the page is a draft or live
- the numbers for all three screen sizes
- what still needs them: forms, buttons without a link, images without alt text, animations
- the undo command, if a page was replaced

Do not call the page finished while a form is static. People lose enquiries that way.

## What becomes what

| Design | Elementor |
|---|---|
| Flexbox, grid, normal flow | Container (flex or grid) with real gaps, per device |
| h1-h6, short labels, links | Heading |
| Paragraphs, lists, tables | Text Editor |
| Links and buttons with a box | Button, including hover colours |
| Images | Image, imported to the Media Library with alt text |
| YouTube embed, line, form with shortcode | Video, Divider, Shortcode |
| SVG icons | Inline SVG in an HTML widget |
| Rotation, glass blur, layered backgrounds, `::before`, card hover | CSS in one widget named "Design extras" at the bottom of the page |

Keep "Design extras" on the page. Deleting it removes those effects.

## Limits to be honest about
- Three widths are measured. Sizes that grow smoothly with the screen (`clamp`, `vw`) become steps.
- Live pages full of animation convert only roughly. Say so before you start, and plan manual work.
- Scripts are not carried over: sliders, tabs, menus and counters need an Elementor widget.
- The phone menu is not created. If the design hides its navigation on phones, build a menu in Elementor.
- The output uses Elementor containers (classic widgets), which work in free Elementor 3.16 or newer. It was tested on 4.4.
- Only convert designs the person owns or may use.
