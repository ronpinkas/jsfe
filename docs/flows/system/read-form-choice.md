# ReadFormChoice

<!-- generated:start -->
**ReadFormChoice** · `read-form-choice` · version 1.6.1 · worker (called by other flows) · steps · isolated scope

> Rank an unreadable answer to a choice question and take the offered option it picks, or a request for a person or for text; otherwise ask again. A withdrawal or a new request leaves with saved form progress.

- **Parameters:** 
  - `form`: 
  - `input`: 
  - `question`: 
  - `question_es`: 
  - `choices`: 
  - `firm`: 
- **Calls:** [live-agent-requested](live-agent-requested.md) (reboot), [collect-input-accept](collect-input-accept.md) (call), [disambiguate-input](disambiguate-input.md) (call)
- **Tools:** none
- **Called by:** [collect-input](collect-input.md) (by name)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set asked, params, shape, rank_params, chain, stay, others, ranked, none_…"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2["set ranked"]
   c1 -- "none_label" --> b2
   n3(["dispatch: intent detection"])
   class n3 endstep
   b2 --> n3
   c1 -- "else" --> n3
   c4{"case"}
   b5(["reboot → live-agent-requested"])
   class b5 endstep
   c4 -- "reply && reply.key === '__agent'" --> b5
   c6{"case"}
   c4 -- "else" --> c6
   b7["set assignment_side_effect"]
   c6 -- "reply && reply.concern === true" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9(["end (back to caller)"])
   class b9 endstep
   c8 -- "reply && reply.concern === true" --> b9
   n10["set picked"]
   c8 -- "else" --> n10
   c11{"case"}
   n10 --> c11
   b12["say: #123;#123;exactConfirmationLine(formInputSpec(cargo,form,input).con…"]
   c11 -- "firm === 'firm' && picked === 'yes'" --> b12
   c13{"case"}
   b12 --> c13
   c11 -- "else" --> c13
   b14["set assignment_side_effect"]
   c13 -- "firm === 'firm' && picked === 'yes'" --> b14
   c15{"case"}
   b14 --> c15
   c13 -- "else" --> c15
   b16(["end (back to caller)"])
   class b16 endstep
   c15 -- "firm === 'firm' && picked === 'yes'" --> b16
   n17["set owner, args"]
   c15 -- "else" --> n17
   c18{"case"}
   n17 --> c18
   b19["set assignment_side_effect"]
   c18 -- "!picked && args.hits.length" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21[["call collect-input-accept"]]
   class b21 flowstep
   c20 -- "!picked && args.hits.length" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   b23(["end (back to caller)"])
   class b23 endstep
   c22 -- "!picked && args.hits.length" --> b23
   c24{"case"}
   c22 -- "else" --> c24
   b25[["call disambiguate-input"]]
   class b25 flowstep
   c24 -- "!picked && args.ambiguous.length" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27(["end (back to caller)"])
   class b27 endstep
   c26 -- "!picked && args.ambiguous.length" --> b27
   c28{"case"}
   c26 -- "else" --> c28
   b29["set assignment_side_effect"]
   c28 -- "!picked && (String(cargo.choiceText #124;#124; '').split(/\s+/).some(function…" --> b29
   c30{"case"}
   b29 --> c30
   c28 -- "else" --> c30
   b31["set assignment_side_effect"]
   c30 -- "!picked && !(String(cargo.choiceText #124;#124; '').split(/\s+/).some(functio…" --> b31
   c32{"case"}
   b31 --> c32
   c30 -- "else" --> c32
   b33(["end (back to caller)"])
   class b33 endstep
   c32 -- "!picked" --> b33
   n34["set said, assignment_side_effect, reading"]
   c32 -- "else" --> n34
   c35{"case"}
   n34 --> c35
   b36["set assignment_side_effect"]
   c35 -- "!reading.hits.length" --> b36
   c37{"case"}
   b36 --> c37
   c35 -- "else" --> c37
   b38(["end (back to caller)"])
   class b38 endstep
   c37 -- "!reading.hits.length" --> b38
   n39["set assignment_side_effect, said_hits"]
   c37 -- "else" --> n39
   n40[["call collect-input-accept"]]
   class n40 flowstep
   n39 --> n40
   DONE(["end (back to caller)"])
   class DONE endstep
   n40 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
