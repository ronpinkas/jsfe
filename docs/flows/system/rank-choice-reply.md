# RankChoiceReply

<!-- generated:start -->
**RankChoiceReply** · `rank-choice-reply` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Worker: rank an answer no reader matched over a question's declared choices and return the pick as cargo.rankedChoice ('' when none), and the arguments extracted for a picked choice that declares parameters as cargo.rankedArguments (null otherwise). insist: only the declared choices are offered and a new request is not taken (a withdrawal still ends the flows); otherwise a person is offered too and a new request leaves. firm: the 'yes' choice is never offered.

- **Parameters:** 
  - `question`: The question (English)
  - `question_es`: The question (Spanish)
  - `choices`: [{key, label?, phrases, parameters?}] as ask-choice takes them; a choice's parameters ([{name, type?, description}]) are extracted when the ranker picks it
  - `rank_descriptions`: Use each reviewed choice's description for ranking only.
  - `insist`: Only the declared choices; a new request stays
  - `firm`: Never offer 'yes'
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [ask-choice](ask-choice.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set assignment_side_effect, rc_asked, rc_stay, rc_ranked, reply"]
   START --> n0
   n1(["dispatch: intent detection"])
   class n1 endstep
   n0 --> n1
   n2["set assignment_side_effect"]
   DONE(["end (back to caller)"])
   class DONE endstep
   n2 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
