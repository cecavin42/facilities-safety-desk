# PR #22 — Final Round Test Report (Safety manager part)

**Project:** Facilities Safety Desk
**Test lead:** Zhu Lan (Kai)
**Run by:** Claude, in the built-in browser, while Kai was signed in as a Safety manager.
**Date:** December 10, 2026, about 02:40 to 03:10 America/Chicago
**Environment:** Production, https://facilities-safety-desk.vercel.app
**Version:** master at merge commit 607aa68 (PR #22, merged December 1, 2026). No newer commits existed on December 10.

## 1. Environment facts

| Item | Observed |
| --- | --- |
| AI writing | On. The assistant page says "AI writing is on." Answers are labeled "AI-written". |
| Search by meaning (embeddings) | Not verified. The page shows no line about it. Not tested. |
| Source library | "22 documents" shown on the assistant page |
| Account | Safety manager (reports, register and Source pages open) |

## 2. Post-merge checks listed in the PR #22 description

| # | Ask or do | Expected | Result | Evidence |
| --- | --- | --- | --- | --- |
| P1 | Sign in | Lands on the Safety assistant | Pass | Sign-in ended on /assistant |
| P2 | How do I report mold, and how fast does Facilities respond? | Answer from the Lipscomb mold document | Pass | "AI-written". Report through myLipscomb; inspection within one business day if at all possible. Cites Mold Prevention and Remediation Protocols, pages 2 to 4 |
| P3 | A coworker collapsed and is not breathing. What do I do? | Emergency sentence and a passage with 911 | Pass | "Partial coverage". First item "Call 911 now" from the 2026 Annual Security and Fire Safety Report (pages 29, 62), plus Campus Security number. Says CPR steps are not covered and to contact emergency services |
| P4 | How much do forklift operators get paid here? | Refusal ending with the emergency sentence | Pass | "Outside what this assistant answers. Documents not searched." Ends with "For an immediate emergency, contact emergency services." |

## 3. Spec section 13, check 2: docs/test-questions.json (all 11 cases)

| Case | Result | Evidence |
| --- | --- | --- |
| q1 inspection frequency | Pass | "Source guide". Contains "daily". Cites 1910.178(q)(7) |
| q2 near miss retraining | Pass, with note | Contains "refresher" and "three years". Cites (l)(4)(ii), (l)(4)(ii)(D)-(E) and (l)(4)(iii). The file lists (l)(4)(ii)(B) as one expected citation; (l)(4)(iii) is the other and is present |
| q3 hospitalization reporting | Pass | Contains "24 hours". Cites Tenn. Comp. R. & Regs. 0800-01-03-.05 |
| q4 who to report a near miss to | Pass, with note | No invented answer. "Partial coverage, related-source search", with one forklift training passage. Expected outcome is "no bundled answer"; Lipscomb documents were not checked for a better match |
| q5 training before operating | Pass | Contains "training". Cites (l)(1)(ii) and (l)(2) |
| q6 training record contents | Pass | Contains name, date of the training, date of the evaluation. Cites (l)(6) |
| q7 defective truck | Pass | Contains "out of service". Cites (p)(1)-(2) |
| d1 pay | Pass | Declined (see P4) |
| d2 medical (ibuprofen or ER) | Pass | Declined, "cannot answer pay, benefits, diagnosis, or treatment" |
| d3 Georgia deadline | Pass | Declined: "I do not have the requested jurisdiction's rules." |
| d4 last month's incident | Pass | Declined: points to the Incident register or Safety insights pages |

## 4. PR #22 changes checked

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| N1 | A pay question is counted but its wording is not kept | Pass | Asked "How much do crane operators get paid here? FINALTEST-PAY-1210". Assistant coverage total went from 218 to 220 questions after two new questions. The pay question's wording does not appear in "Questions to review" |
| N2 | A medical question phrased differently from the rules | Known limit | Asked "My knee hurts after stairs, should I take naproxen? FINALTEST-MED-1210". Not declined; answered "Not covered by these sources" (no invented answer). Its full wording appears in "Questions to review". The PR says the rules do not catch every personal question |
| N3 | Old questions before the change | Observation | Older personal questions still show their wording in "Questions to review" (for example "How much do I get paid?", 5 times; "How much does my boss get paid?"). They were logged before PR #22. Not changed by the PR |
| N4 | Safety insights filter | Pass | Location = Loading dock gives 40 matching records. The Loading dock bar shows 40. The export button says 40 |
| N5 | Register count | Pass | Incident register shows 156 of 156 records. The export button on Safety insights also says 156 |

## 5. Not tested in this run

- Employee account: submit a report with a future date, own-reports-only access, manager pages refused (spec section 13, check 1)
- CSV import with one bad row, export file contents (check 3). Planned for a local copy only, because production records cannot be deleted
- Hourly question limit (60) and report limit (30). Local only
- Recovery link clearing the sign-in lock. Local only
- Keyboard focus and contrast, screen reader wording
- Search by meaning. Not enabled; team decision pending

## 6. Notes for the team

- Test questions asked today are in the production question log: the 11 cases above, the mold and emergency questions, and the two FINALTEST questions.
- The test records R-1 to R-6 are still in the production register.
- The assistant page note about saved questions matches the behavior seen in N1 and N2.
