# CollectInput

<!-- generated:start -->
**CollectInput** · `collect-input` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Worker: ask the form's current input once and file the answer wherever it belongs in the form chain (matchInputs, decided by scope; a declared confirm_against pair is asked). One reading → collect-input-accept; ambiguous → disambiguate-input; a question about the form's data → provide-data; an answer with words that fits nothing → the reply ranker (read-form-choice); an answer without words → counted as a miss, asked again, and the fourth (max_misses) → DISPATCH. Params: form, current, questions, provides, exit_context(_es).

- **Parameters:** 
  - `form`: form
  - `current`: current
  - `questions`: questions
  - `provides`: provides
  - `exit_context`: exit_context
  - `exit_context_es`: exit_context_es
- **Calls:** {{ci_exhaustion.flow}} (reboot), [give-up](give-up.md) (reboot), [prepare-input](prepare-input.md) (call), {{ci_spec.refresh}} (call), [ask-choice](ask-choice.md) (call), {{ci_routed}} (call), {{ci_no_flow}} (call), [resume-form](resume-form.md) (reboot), [disambiguate-input](disambiguate-input.md) (call), [collect-input-accept](collect-input-accept.md) (call), [provide-data](provide-data.md) (call), [read-form-choice](read-form-choice.md) (by name), [read-confirm-reply](read-confirm-reply.md) (call), {{ci_reply_reader}} (call)
- **Tools:** none
- **Called by:** [run-form](run-form.md), [read-confirm-reply](read-confirm-reply.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set ci_spec, ci_names"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2(["end (back to caller)"])
   class b2 endstep
   c1 -- "!ci_spec" --> b2
   n3["set ci_missed, ci_max, ci_misses, ci_miss_limit, ci_must"]
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5(["dispatch: intent detection"])
   class b5 endstep
   c4 -- "ci_misses #gt;= ci_miss_limit && !ci_must" --> b5
   n6["set ci_ctx, ci_ctx_es"]
   c4 -- "else" --> n6
   c7{"case"}
   n6 --> c7
   b8["set ci_exhaustion"]
   c7 -- "ci_missed #gt;= ci_max" --> b8
   c9{"case"}
   b8 --> c9
   c7 -- "else" --> c9
   b10(["reboot → #123;#123;ci_exhaustion.flow#125;#125;"])
   class b10 endstep
   c9 -- "ci_exhaustion" --> b10
   c11{"case"}
   c9 -- "else" --> c11
   b12(["dispatch: intent detection"])
   class b12 endstep
   c11 -- "(ci_missed #gt;= ci_max) && !!formIncompleteOutcome(cargo,form,#123;outcome:…" --> b12
   c13{"case"}
   c11 -- "else" --> c13
   c14{"case"}
   c13 -- "ci_missed #gt;= ci_max" --> c14
   c13 -- "else" --> c14
   b15(["reboot → give-up"])
   class b15 endstep
   c14 -- "ci_missed #gt;= ci_max" --> b15
   n16[["call prepare-input"]]
   class n16 flowstep
   c14 -- "else" --> n16
   c17{"case"}
   n16 --> c17
   b18[["call #123;#123;ci_spec.refresh#125;#125;"]]
   class b18 flowstep
   c17 -- "ci_spec.refresh" --> b18
   n19["set ci_spec, ci_d, ci_q, ci_q_es, assignment_side_effect, ci_choices, ci_…"]
   b18 --> n19
   c17 -- "else" --> n19
   n20[["call ask-choice ci_q"]]
   class n20 flowstep
   n19 --> n20
   n21["set assignment_side_effect, ci_routed"]
   n20 --> n21
   c22{"case"}
   n21 --> c22
   b23[["call #123;#123;ci_routed#125;#125;"]]
   class b23 flowstep
   c22 -- "ci_routed" --> b23
   c24{"case"}
   b23 --> c24
   c22 -- "else" --> c24
   b25(["end (back to caller)"])
   class b25 endstep
   c24 -- "ci_routed" --> b25
   n26["set ci_partial"]
   c24 -- "else" --> n26
   c27{"case"}
   n26 --> c27
   b28(["end (back to caller)"])
   class b28 endstep
   c27 -- "ci_partial === 'hold'" --> b28
   n29["set ci_no_owner, ci_no_flow, ci_no_up"]
   c27 -- "else" --> n29
   c30{"case"}
   n29 --> c30
   b31[["call #123;#123;ci_no_flow#125;#125;"]]
   class b31 flowstep
   c30 -- "ci_no_flow" --> b31
   c32{"case"}
   b31 --> c32
   c30 -- "else" --> c32
   b33(["reboot → resume-form"])
   class b33 endstep
   c32 -- "ci_no_flow && ci_no_up" --> b33
   c34{"case"}
   c32 -- "else" --> c34
   b35(["end (back to caller)"])
   class b35 endstep
   c34 -- "ci_no_flow" --> b35
   n36["set ci_chain, ci_group_form, ci_m, assignment_side_effect, ci_qkey"]
   c34 -- "else" --> n36
   c37{"case"}
   n36 --> c37
   b38["set assignment_side_effect"]
   c37 -- "ci_m.hits.length #124;#124; ci_m.ambiguous.length #124;#124; ci_m.questions.length #124;#124;…" --> b38
   n39["set ci_said"]
   b38 --> n39
   c37 -- "else" --> n39
   c40{"case"}
   n39 --> c40
   b41[["call disambiguate-input"]]
   class b41 flowstep
   c40 -- "ci_m.questions.length #gt; 0 && ci_m.ambiguous.length #gt; 0" --> b41
   c42{"case"}
   b41 --> c42
   c40 -- "else" --> c42
   b43[["call collect-input-accept"]]
   class b43 flowstep
   c42 -- "ci_m.questions.length #gt; 0 && !ci_m.ambiguous.length && ci_m.hits.leng…" --> b43
   n44["set ci_skip_gate"]
   b43 --> n44
   c42 -- "else" --> n44
   c45{"case"}
   n44 --> c45
   b46[["call provide-data"]]
   class b46 flowstep
   c45 -- "ci_m.questions.length #gt; 0" --> b46
   c47{"case"}
   b46 --> c47
   c45 -- "else" --> c47
   b48(["end (back to caller)"])
   class b48 endstep
   c47 -- "ci_m.questions.length #gt; 0" --> b48
   n49["set ci_reply_reader, ci_clarify"]
   c47 -- "else" --> n49
   c50{"case"}
   n49 --> c50
   b51["set assignment_side_effect"]
   c50 -- "ci_clarify" --> b51
   c52{"case"}
   b51 --> c52
   c50 -- "else" --> c52
   b53["say: #123;#123;confirmOutOfOrderLine(ci_clarify,ci_clarify.value,'en',ca…"]
   c52 -- "ci_clarify" --> b53
   c54{"case"}
   b53 --> c54
   c52 -- "else" --> c54
   b55(["end (back to caller)"])
   class b55 endstep
   c54 -- "ci_clarify" --> b55
   c56{"case"}
   c54 -- "else" --> c56
   b57[["call disambiguate-input"]]
   class b57 flowstep
   c56 -- "ci_m.ambiguous.length #gt; 0" --> b57
   b58[["call collect-input-accept"]]
   class b58 flowstep
   c56 -- "ci_m.hits.length #gt; 0" --> b58
   b59(["end (back to caller)"])
   class b59 endstep
   c56 -- "ci_m.questions.length #gt; 0" --> b59
   b60[["call provide-data"]]
   class b60 flowstep
   c56 -- "ci_qkey && ci_qkey.indexOf('__') !== 0" --> b60
   b61[["call read-confirm-reply"]]
   class b61 flowstep
   c56 -- "ci_said && ci_group_form" --> b61
   b62[["call #123;#123;ci_reply_reader#125;#125;"]]
   class b62 flowstep
   c56 -- "ci_said" --> b62
   b63["set assignment_side_effect"]
   c56 -- "else" --> b63
   DONE(["end (back to caller)"])
   class DONE endstep
   b57 --> DONE
   b58 --> DONE
   b60 --> DONE
   b61 --> DONE
   b62 --> DONE
   b63 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
