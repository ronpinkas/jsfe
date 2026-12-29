# ReadConfirmReply

<!-- generated:start -->
**ReadConfirmReply** · `read-confirm-reply` · version 1.6.0 · worker (called by other flows) · steps · isolated scope

> Rank an unreadable answer to a confirmation: it declines (NO), picks another of the form's choices (a correction, read as that input's answer), says a named field read back is wrong (confirm.named_fields: that input is asked again), asks for a person, or is asked again; a withdrawal or a new request leaves with saved form progress. A soft confirmation is also offered YES, which confirms; a firm one never is.

- **Parameters:** 
  - `form`: 
  - `confirmation`: 
  - `question`: 
  - `question_es`: 
  - `named_fields`: 
  - `reply_context`: 
  - `rank_parameters`: 
  - `invites`: 
  - `partial`: Fields recognized in an incomplete reply that may need clarification.
- **Calls:** [live-agent-requested](live-agent-requested.md) (reboot), [collect-input-accept](collect-input-accept.md) (call), [provide-data](provide-data.md) (call), [collect-input](collect-input.md) (call)
- **Tools:** none
- **Called by:** [confirm-form](confirm-form.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set asked, stay, chain, prompt, others, fields, field_arguments, edits, r…"]
   START --> n0
   n1(["dispatch: intent detection"])
   class n1 endstep
   n0 --> n1
   c2{"case"}
   b3(["reboot → live-agent-requested"])
   class b3 endstep
   c2 -- "reply && reply.key === '__agent'" --> b3
   c4{"case"}
   c2 -- "else" --> c4
   b5["set batch"]
   c4 -- "reply && reply.groups" --> b5
   c6{"case"}
   b5 --> c6
   c4 -- "else" --> c6
   b7[["call collect-input-accept"]]
   class b7 flowstep
   c6 -- "batch && batch.hits.length" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9["set assignment_side_effect"]
   c8 -- "batch" --> b9
   c10{"case"}
   b9 --> c10
   c8 -- "else" --> c10
   b11["set assignment_side_effect"]
   c10 -- "batch && batch.clarify.length" --> b11
   c12{"case"}
   b11 --> c12
   c10 -- "else" --> c12
   b13[["call provide-data"]]
   class b13 flowstep
   c12 -- "batch && batch.answer && batch.answer.fact" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15["say: #123;#123;batch.answer.en#125;#125;"]
   c14 -- "batch && batch.answer && !batch.answer.fact" --> b15
   c16{"case"}
   b15 --> c16
   c14 -- "else" --> c16
   b17(["return to host / AI"])
   class b17 endstep
   c16 -- "batch && batch.handoff" --> b17
   c18{"case"}
   c16 -- "else" --> c18
   b19["set askField"]
   c18 -- "batch && batch.clarify.length" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21[["call collect-input"]]
   class b21 flowstep
   c20 -- "askField" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   b23(["end (back to caller)"])
   class b23 endstep
   c22 -- "batch" --> b23
   c24{"case"}
   c22 -- "else" --> c24
   b25["set assignment_side_effect"]
   c24 -- "reply && reply.concern === true" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27(["end (back to caller)"])
   class b27 endstep
   c26 -- "reply && reply.concern === true" --> b27
   n28["set picked, reading, args"]
   c26 -- "else" --> n28
   c29{"case"}
   n28 --> c29
   b30[["call collect-input-accept"]]
   class b30 flowstep
   c29 -- "reading && reading.hits.length" --> b30
   n31["set field, corrections"]
   b30 --> n31
   c29 -- "else" --> n31
   c32{"case"}
   n31 --> c32
   b33[["call collect-input-accept"]]
   class b33 flowstep
   c32 -- "corrections.length" --> b33
   c34{"case"}
   b33 --> c34
   c32 -- "else" --> c34
   b35["set assignment_side_effect"]
   c34 -- "field && !corrections.length" --> b35
   n36["set edit, edit_hits"]
   b35 --> n36
   c34 -- "else" --> n36
   c37{"case"}
   n36 --> c37
   b38[["call collect-input-accept"]]
   class b38 flowstep
   c37 -- "edit_hits.length" --> b38
   c39{"case"}
   b38 --> c39
   c37 -- "else" --> c39
   b40[["call collect-input-accept"]]
   class b40 flowstep
   c39 -- "!picked && args.hits.length" --> b40
   n41["set assignment_side_effect"]
   b40 --> n41
   c39 -- "else" --> n41
   DONE(["end (back to caller)"])
   class DONE endstep
   n41 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
