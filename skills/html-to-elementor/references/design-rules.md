# Designing for an easy Elementor page

Read this when you are writing the HTML yourself.

- **One section per band.** `<section>` with a background, then one inner wrapper with `max-width` and `margin: 0 auto`. Each becomes one tidy container.
- **Use flex or grid with `gap`.** Floats and inline-block convert, but the owner gets odd margins to edit.
- **Name things.** `id`, `aria-label` or the first class becomes the name in Elementor's Navigator. `class="pricing"` beats `class="a1"`.
- **Real text.** No text inside images or SVG. It could not be edited, and search engines read it poorly.
- **Google Fonts or fonts already on the site.** Elementor loads Google Fonts by name. Load the italic too if you use `<em>`, or the widths will differ.
- **Two-colour linear gradients** become native settings. Anything more complex lands in "Design extras".
- **Write the phone layout.** Breakpoints at 1024 px and 767 px match Elementor's own. At other widths the design and the page switch layout at different moments.
- **Keep scripts out of the layout.** If content only appears after scrolling or a click, the converter may record it as hidden.
- **Links, not buttons, for navigation.** `<a href>` keeps its target. `<button>` has none to keep.
- **Alt text on every image**, and one `h1`.
