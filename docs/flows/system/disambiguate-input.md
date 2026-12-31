# DisambiguateInput

<!-- generated:start -->
**DisambiguateInput** · `disambiguate-input` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Worker: the answer fits two or more inputs at the same scope (or a declared confirm_against pair). Stores the unambiguous readings, asks which input the rest was for (keys 1..n, never 8), stores the pick. No pick: nothing stored, not a miss. Params: readings, hits.

- **Parameters:** 
  - `readings`: The ambiguous readings
  - `hits`: Readings to store as they are
  - `remaining`: 
- **Calls:** [collect-input-accept](collect-input-accept.md) (call), [prepare-input](prepare-input.md) (call), [disambiguate-input](disambiguate-input.md) (replace), [ask-choice](ask-choice.md) (call)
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
   n3["set di_form, di_group"]
   b2 --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5["set assignment_side_effect"]
   c4 -- "di_group && Array.isArray(hits) && hits.length #gt; 0" --> b5
   c6{"case"}
   b5 --> c6
   c4 -- "else" --> c6
   b7[["call prepare-input"]]
   class b7 flowstep
   c6 -- "di_group" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9["set readings"]
   c8 -- "di_group" --> b9
   n10["set di_same"]
   b9 --> n10
   c8 -- "else" --> n10
   c11{"case"}
   n10 --> c11
   b12[["call collect-input-accept"]]
   class b12 flowstep
   c11 -- "di_same.length #gt; 0" --> b12
   n13["set di_next, di_rest"]
   b12 --> n13
   c11 -- "else" --> n13
   c14{"case"}
   n13 --> c14
   b15(["replace → disambiguate-input"])
   class b15 endstep
   c14 -- "di_next.length #gt; 0" --> b15
   c16{"case"}
   c14 -- "else" --> c16
   b17(["end (back to caller)"])
   class b17 endstep
   c16 -- "di_same.length #gt; 0" --> b17
   n18["set di_keys, di_differ, di_shown, di_named, di_shown_es, di_say, di_say_e…"]
   c16 -- "else" --> n18
   n19[["call ask-choice di_prompt"]]
   class n19 flowstep
   n18 --> n19
   n20["set assignment_side_effect, di_pick"]
   n19 --> n20
   c21{"case"}
   n20 --> c21
   b22["set assignment_side_effect"]
   c21 -- "di_pick" --> b22
   n23["set di_words"]
   b22 --> n23
   c21 -- "else" --> n23
   c24{"case"}
   n23 --> c24
   b25(["dispatch: intent detection"])
   class b25 endstep
   c24 -- "!di_pick && di_words #gt;= 3 && !di_must" --> b25
   c26{"case"}
   c24 -- "else" --> c26
   b27["set di_misses"]
   c26 -- "!di_pick" --> b27
   c28{"case"}
   b27 --> c28
   c26 -- "else" --> c28
   b29(["dispatch: intent detection"])
   class b29 endstep
   c28 -- "!di_pick && !di_must" --> b29
   c30{"case"}
   c28 -- "else" --> c30
   b31(["replace → disambiguate-input"])
   class b31 endstep
   c30 -- "!di_pick" --> b31
   c32{"case"}
   c30 -- "else" --> c32
   b33["set assignment_side_effect"]
   c32 -- "di_pick" --> b33
   c34{"case"}
   b33 --> c34
   c32 -- "else" --> c34
   b35[["call collect-input-accept"]]
   class b35 flowstep
   c34 -- "di_pick" --> b35
   n36["set di_next, di_rest"]
   b35 --> n36
   c34 -- "else" --> n36
   c37{"case"}
   n36 --> c37
   b38(["replace → disambiguate-input"])
   class b38 endstep
   c37 -- "di_next.length #gt; 0" --> b38
   DONE(["end (back to caller)"])
   class DONE endstep
   c37 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
