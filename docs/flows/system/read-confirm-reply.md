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
   n0["set decline, asked, unrelated, stay, chain, prompt, others, fields, field…"]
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
   b5["say: #123;#123;unrelated.say#125;#125;"]
   c4 -- "unrelated && reply && reply.stayed" --> b5
   c6{"case"}
   b5 --> c6
   c4 -- "else" --> c6
   b7["set assignment_side_effect"]
   c6 -- "unrelated && reply && reply.stayed" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9(["end (back to caller)"])
   class b9 endstep
   c8 -- "unrelated && reply && reply.stayed" --> b9
   c10{"case"}
   c8 -- "else" --> c10
   b11["set batch"]
   c10 -- "reply && reply.groups" --> b11
   c12{"case"}
   b11 --> c12
   c10 -- "else" --> c12
   b13[["call collect-input-accept"]]
   class b13 flowstep
   c12 -- "batch && batch.hits.length" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15["set assignment_side_effect"]
   c14 -- "collector && (!batch #124;#124; batch.outcome!=='changed')" --> b15
   c16{"case"}
   b15 --> c16
   c14 -- "else" --> c16
   b17["set assignment_side_effect"]
   c16 -- "collector && batch && batch.outcome==='changed'" --> b17
   c18{"case"}
   b17 --> c18
   c16 -- "else" --> c18
   b19["set assignment_side_effect"]
   c18 -- "batch && !collector" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21["set assignment_side_effect"]
   c20 -- "batch && batch.clarify.length" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   b23[["call provide-data"]]
   class b23 flowstep
   c22 -- "batch && batch.answer && batch.answer.fact" --> b23
   c24{"case"}
   b23 --> c24
   c22 -- "else" --> c24
   b25["say: #123;#123;batch.answer.en#125;#125;"]
   c24 -- "batch && batch.answer && !batch.answer.fact" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27(["return to host / AI"])
   class b27 endstep
   c26 -- "batch && batch.handoff" --> b27
   c28{"case"}
   c26 -- "else" --> c28
   b29["set askField"]
   c28 -- "batch && batch.clarify.length" --> b29
   c30{"case"}
   b29 --> c30
   c28 -- "else" --> c30
   b31[["call collect-input"]]
   class b31 flowstep
   c30 -- "askField && (collector!==form #124;#124; askField!==input)" --> b31
   c32{"case"}
   b31 --> c32
   c30 -- "else" --> c32
   b33(["end (back to caller)"])
   class b33 endstep
   c32 -- "batch #124;#124; collector" --> b33
   c34{"case"}
   c32 -- "else" --> c34
   b35["set assignment_side_effect"]
   c34 -- "reply && reply.concern === true" --> b35
   c36{"case"}
   b35 --> c36
   c34 -- "else" --> c36
   b37(["end (back to caller)"])
   class b37 endstep
   c36 -- "reply && reply.concern === true" --> b37
   n38["set picked, reading, args"]
   c36 -- "else" --> n38
   c39{"case"}
   n38 --> c39
   b40[["call collect-input-accept"]]
   class b40 flowstep
   c39 -- "reading && reading.hits.length" --> b40
   n41["set field, corrections"]
   b40 --> n41
   c39 -- "else" --> n41
   c42{"case"}
   n41 --> c42
   b43[["call collect-input-accept"]]
   class b43 flowstep
   c42 -- "corrections.length" --> b43
   c44{"case"}
   b43 --> c44
   c42 -- "else" --> c44
   b45["set assignment_side_effect"]
   c44 -- "field && !corrections.length" --> b45
   n46["set edit, edit_hits"]
   b45 --> n46
   c44 -- "else" --> n46
   c47{"case"}
   n46 --> c47
   b48[["call collect-input-accept"]]
   class b48 flowstep
   c47 -- "edit_hits.length" --> b48
   c49{"case"}
   b48 --> c49
   c47 -- "else" --> c49
   b50[["call collect-input-accept"]]
   class b50 flowstep
   c49 -- "!picked && args.hits.length" --> b50
   n51["set assignment_side_effect"]
   b50 --> n51
   c49 -- "else" --> n51
   DONE(["end (back to caller)"])
   class DONE endstep
   n51 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
