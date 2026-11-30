# TransferToLine

<!-- generated:start -->
**TransferToLine** · `transfer-to-line` · version 1.2.0 · worker (called by other flows) · steps · isolated scope

> Worker: offer to connect the caller with the tenant's department `line` (a key of cargo.transferLines). On a call inside its hours YES sets cargo.transferTo and ends the flows with the connecting line; otherwise, or on NO, its number and hours are given.

- **Parameters:** 
  - `line`: The department key (cargo.transferLines)
  - `lead`: Optional sentence said before the offer (English)
  - `lead_es`: Optional sentence said before the offer (Spanish)
  - `confirmed`: true when the caller already asked to be connected: no question, the transfer starts
  - `no_closing`: Internal: true when the calling flow continues the conversation itself, so no closing question is asked.
- **Calls:** [ask-choice](ask-choice.md) (call)
- **Tools:** none
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set tl"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2["say: #123;#123;(typeof lead === 'string' && lead ? lead + ' ' : '')#125;#125;Sor…"]
   c1 -- "!tl" --> b2
   c3{"case"}
   b2 --> c3
   c1 -- "else" --> c3
   b4(["end (back to caller)"])
   class b4 endstep
   c3 -- "!tl" --> b4
   n5["set tl_name, tl_name_es, tl_reach, tl_reach_es, tl_closed, tl_closed_es"]
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7["say: #123;#123;(typeof lead === 'string' && lead ? lead + ' ' : '') + tl…"]
   c6 -- "tl.available !== true && cargo.voice" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9["say: #123;#123;(typeof lead === 'string' && lead ? lead + ' ' : '') + tl…"]
   c8 -- "tl.available !== true && !cargo.voice" --> b9
   c10{"case"}
   b9 --> c10
   c8 -- "else" --> c10
   b11(["end (back to caller)"])
   class b11 endstep
   c10 -- "tl.available !== true" --> b11
   c12{"case"}
   c10 -- "else" --> c12
   b13["set assignment_side_effect"]
   c12 -- "confirmed === true #124;#124; confirmed === 'true'" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15(["return to host / AI"])
   class b15 endstep
   c14 -- "confirmed === true #124;#124; confirmed === 'true'" --> b15
   n16["set tl_q, tl_q_es"]
   c14 -- "else" --> n16
   n17[["call ask-choice tl_q"]]
   class n17 flowstep
   n16 --> n17
   c18{"case"}
   n17 --> c18
   b19["set assignment_side_effect"]
   c18 -- "cargo.choice === 'yes'" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21(["return to host / AI"])
   class b21 endstep
   c20 -- "cargo.choice === 'yes'" --> b21
   n22["say: Okay. #123;#123;tl_reach#125;#125;#123;#123;typeof no_closing !== 'undefined' && (n…"]
   c20 -- "else" --> n22
   n23(["end (back to caller)"])
   class n23 endstep
   n22 --> n23
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
