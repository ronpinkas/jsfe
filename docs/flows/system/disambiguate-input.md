# DisambiguateInput

<!-- generated:start -->
**DisambiguateInput** · `disambiguate-input` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Worker: the answer fits two or more inputs at the same scope (or a declared confirm_against pair). Stores the unambiguous readings, asks which input the rest was for (keys 1..n, never 8), stores the pick. No pick: nothing stored, not a miss. Params: readings, hits.

- **Parameters:** 
  - `readings`: The ambiguous readings
  - `hits`: Readings to store as they are
  - `remaining`: 
- **Calls:** [collect-input-accept](collect-input-accept.md) (call), [ask-choice](ask-choice.md) (call), [disambiguate-input](disambiguate-input.md) (replace)
- **Tools:** none
- **Called by:** [run-form](run-form.md), [collect-input](collect-input.md), [collect-input-accept](collect-input-accept.md), [disambiguate-input](disambiguate-input.md), [confirm-form](confirm-form.md), [collect-service-answer](collect-service-answer.md), [read-form-choice](read-form-choice.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call collect-input-accept"]]
   class b2 flowstep
   c1 -- "Array.isArray(hits) && hits.length #gt; 0" --> b2
   n3["set di_keys, di_differ, di_shown, di_shown_es, di_choices, di_value, di_q…"]
   b2 --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5[["call ask-choice di_prompt"]]
   class b5 flowstep
   c4 -- "di_differ" --> b5
   c6{"case"}
   b5 --> c6
   c4 -- "else" --> c6
   b7[["call ask-choice di_prompt"]]
   class b7 flowstep
   c6 -- "!di_differ" --> b7
   n8["set assignment_side_effect, di_pick"]
   b7 --> n8
   c6 -- "else" --> n8
   c9{"case"}
   n8 --> c9
   b10["set assignment_side_effect"]
   c9 -- "di_pick" --> b10
   n11["set di_words"]
   b10 --> n11
   c9 -- "else" --> n11
   c12{"case"}
   n11 --> c12
   b13(["dispatch: intent detection"])
   class b13 endstep
   c12 -- "!di_pick && di_words #gt;= 3 && !di_must" --> b13
   c14{"case"}
   c12 -- "else" --> c14
   b15["set di_misses"]
   c14 -- "!di_pick" --> b15
   c16{"case"}
   b15 --> c16
   c14 -- "else" --> c16
   b17(["dispatch: intent detection"])
   class b17 endstep
   c16 -- "!di_pick && di_misses #gt;= 2 && !di_must" --> b17
   c18{"case"}
   c16 -- "else" --> c18
   b19(["replace → disambiguate-input"])
   class b19 endstep
   c18 -- "!di_pick" --> b19
   c20{"case"}
   c18 -- "else" --> c20
   b21[["call collect-input-accept"]]
   class b21 flowstep
   c20 -- "di_pick" --> b21
   n22["set di_next, di_rest"]
   b21 --> n22
   c20 -- "else" --> n22
   c23{"case"}
   n22 --> c23
   b24(["replace → disambiguate-input"])
   class b24 endstep
   c23 -- "di_next.length #gt; 0" --> b24
   DONE(["end (back to caller)"])
   class DONE endstep
   c23 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
