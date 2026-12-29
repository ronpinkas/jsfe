# ReadConfirmReply

<!-- generated:start -->
**ReadConfirmReply** · `read-confirm-reply` · version 1.6.0 · worker (called by other flows) · steps · isolated scope

> Rank an unreadable answer to a confirmation: it declines (NO), picks another of the form's choices (a correction, read as that input's answer), says a named field read back is wrong (confirm.named_fields: that input is asked again), asks for a person, or is asked again; a withdrawal or a new request leaves with saved form progress. A soft confirmation is also offered YES, which confirms; a firm one never is.

- **Parameters:** 
  - `form`: 
  - `collector`: The form collecting an input instead of a confirmation
  - `input`: The input being collected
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
- **Called by:** [collect-input](collect-input.md), [confirm-form](confirm-form.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set decline, asked, stay, chain, prompt, others, fields, field_arguments,…"]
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
   c8 -- "collector && (!batch #124;#124; batch.outcome!=='changed')" --> b9
   c10{"case"}
   b9 --> c10
   c8 -- "else" --> c10
   b11["set assignment_side_effect"]
   c10 -- "collector && batch && batch.outcome==='changed'" --> b11
   c12{"case"}
   b11 --> c12
   c10 -- "else" --> c12
   b13["set assignment_side_effect"]
   c12 -- "batch && !collector" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15["set assignment_side_effect"]
   c14 -- "batch && batch.clarify.length" --> b15
   c16{"case"}
   b15 --> c16
   c14 -- "else" --> c16
   b17[["call provide-data"]]
   class b17 flowstep
   c16 -- "batch && batch.answer && batch.answer.fact" --> b17
   c18{"case"}
   b17 --> c18
   c16 -- "else" --> c18
   b19["say: #123;#123;batch.answer.en#125;#125;"]
   c18 -- "batch && batch.answer && !batch.answer.fact" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21(["return to host / AI"])
   class b21 endstep
   c20 -- "batch && batch.handoff" --> b21
   c22{"case"}
   c20 -- "else" --> c22
   b23["set askField"]
   c22 -- "batch && batch.clarify.length" --> b23
   c24{"case"}
   b23 --> c24
   c22 -- "else" --> c24
   b25[["call collect-input"]]
   class b25 flowstep
   c24 -- "askField && (collector!==form #124;#124; askField!==input)" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27(["end (back to caller)"])
   class b27 endstep
   c26 -- "batch #124;#124; collector" --> b27
   c28{"case"}
   c26 -- "else" --> c28
   b29["set assignment_side_effect"]
   c28 -- "reply && reply.concern === true" --> b29
   c30{"case"}
   b29 --> c30
   c28 -- "else" --> c30
   b31(["end (back to caller)"])
   class b31 endstep
   c30 -- "reply && reply.concern === true" --> b31
   n32["set picked, reading, args"]
   c30 -- "else" --> n32
   c33{"case"}
   n32 --> c33
   b34[["call collect-input-accept"]]
   class b34 flowstep
   c33 -- "reading && reading.hits.length" --> b34
   n35["set field, corrections"]
   b34 --> n35
   c33 -- "else" --> n35
   c36{"case"}
   n35 --> c36
   b37[["call collect-input-accept"]]
   class b37 flowstep
   c36 -- "corrections.length" --> b37
   c38{"case"}
   b37 --> c38
   c36 -- "else" --> c38
   b39["set assignment_side_effect"]
   c38 -- "field && !corrections.length" --> b39
   n40["set edit, edit_hits"]
   b39 --> n40
   c38 -- "else" --> n40
   c41{"case"}
   n40 --> c41
   b42[["call collect-input-accept"]]
   class b42 flowstep
   c41 -- "edit_hits.length" --> b42
   c43{"case"}
   b42 --> c43
   c41 -- "else" --> c43
   b44[["call collect-input-accept"]]
   class b44 flowstep
   c43 -- "!picked && args.hits.length" --> b44
   n45["set assignment_side_effect"]
   b44 --> n45
   c43 -- "else" --> n45
   DONE(["end (back to caller)"])
   class DONE endstep
   n45 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
