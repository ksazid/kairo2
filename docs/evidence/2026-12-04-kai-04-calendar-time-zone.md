# KAI-04: Calendar today and consistent publishing time

Calendar used an August 2026 fixture as its initial date and assumed UTC everywhere, while Content Preview parsed its date input in the computer's time zone.

Calendar now opens to today. Week, month, list, the Calendar drawer, and Content Preview use a shared publishing time zone. Workspace settings do not have a server-side time-zone setting today, so the browser's detected zone is explicitly labelled as the fallback. An explicit selection is remembered for that Brand in this browser; it is not silently made a workspace-wide setting. The schedule API and database still receive the same single UTC instant. A wall time skipped by daylight saving is rejected, and an ambiguous repeated time is rejected with instructions to choose UTC if the exact repeated occurrence is needed.

Week view covers all 24 hours, with usual daytime hours initially in view. Existing approvals, schedule identity and backend semantics remain unchanged. No database migration or publishing change.

The browser tests also guard the timezone selector and filters from overlapping the view buttons at standard laptop widths. Focused Calendar and timezone tests passed (12).
