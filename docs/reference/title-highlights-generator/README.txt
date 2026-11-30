Title & Highlights Generator - code extract
Taken from the Executive Dashboard (scripts/dashboard_template.html), Product Hub > Title & Highlights Generator, on 2026-11-30.

Files
- title_highlights_generator.js   The logic (template lines 8572-9989):
    * Generator: one priority list per Marketplace > Brand > Category > Fitment (Universal/Specific).
      Items fill the title in priority order while they fit; whatever does not fit goes to the highlights.
    * Fitment shortener: turns SEMA fitment lines into the most detailed text that fits
      (full years > "Select" > short years > make + vehicle type).
    * Presets: saved priority lists, assigned per category.
    * Bulk request: upload one row per listing, get Title / Highlights / Notes back.
    * Vehicle reference (ACES ExportVehicle): works out SUV / Truck / Car / Van per fitment.
- title_highlights_generator.html The generator panel layout (template lines 1885-1920).
- title_highlights_generator.css  The generator styles (gen-* rules).

Note: this is a reference copy for reading and sharing. It does not run by itself. It relies on shared
dashboard code (the database connection, vendor/SEMA data tables, and helpers such as hubLvlNorm,
hubVlKey, hubXlsx and hubReadXlsx) that live elsewhere in the template.
