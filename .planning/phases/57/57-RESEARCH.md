# Phase 57 Research: Unified Single Warning Banner with Dynamic Missing Field Itemization

## Context & User Issue
1. User reports: start setup guide is asked multiple times in opportunities page and settings page when there is some required field not entered by the user. Only display once and make sure you mention what is that user is missing
2. In the screenshot provided by user:
   - On Settings page: there are TWO banners displaying the exact same message: the top global banner (#global-setup-banner) AND the nested settings banner (#settings-setup-banner).
   - On Opportunities page: top global banner (#global-setup-banner) AND legacy #fresh-start-banner both show simultaneously.
   - Furthermore, the message is generic: Finish setup to start getting matches: add your job titles, locations, and AI key. It does not inform the user which specific field is actually missing.

## Desired Behavior
1. Single Banner Guarantee:
   - Remove redundant banners: eliminate duplicate #settings-setup-banner inside #view-config, and consolidate fresh start behavior.
   - Exactly ONE banner (#global-setup-banner) exists at the top of the main content deck.
2. Dynamic Itemization of Missing Fields:
   - Dynamically compute which specific prerequisites are missing:
     - If roles missing: job titles
     - If locations missing: target locations
     - If country scope missing: country scope
     - If AI key missing: AI API key
   - Format clear, actionable text:
     Finish setup to start getting matches. Missing: [itemized list].
     Example: Finish setup to start getting matches. Missing: AI API key (Gemini, Claude, or OpenAI).
     Example: Finish setup to start getting matches. Missing: job titles, target locations.
3. Disappear completely when all requirements are present.