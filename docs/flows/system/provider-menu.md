# ProviderMenu

<!-- generated:start -->
**ProviderMenu** · `provider-menu` · version 1.2.0 · worker (called by other flows) · steps · isolated scope

> Worker: after a provider answered, offer its menu (provides.menu: question(_voice)(_es) with {verb} / {name}; choices [{ key, phrases, flow, exact, set }]; done { phrases, say(_es) }). A fact or set named by its words is answered and the menu comes back (only when the phrase is the whole reply, unless menu.whole_phrases is false; a phrase inside a sentence goes to the reply ranker, whose no-pick is the host's); an action runs its flow (replace) after setting its `set` cargo fields; done says goodbye. Other phrases: DISPATCH. No phrases: asked once more, then 'anything else?'. Params: provides, retry.

- **Parameters:** 
  - `provides`: The provider catalog
  - `retry`: '1' on the re-ask
  - `repeats`: How often each class of reply was already answered by asking again
  - `lead`: Said before the question asked again
  - `lead_es`: 
- **Calls:** [ask-choice](ask-choice.md) (call), [read-provider-reply](read-provider-reply.md) (call), [answer-facts](answer-facts.md) (call), {{pm_flow}} (replace), [provider-menu](provider-menu.md) (replace), {{pm_exit.flow}} (replace)
- **Tools:** none
- **Called by:** [provide-data](provide-data.md), [provider-menu](provider-menu.md), [provider-unanswered](provider-unanswered.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set pm_who, pm_q, pm_q_es, pm_choices"]
   START --> n0
   n1[["call ask-choice pm_q"]]
   class n1 flowstep
   n0 --> n1
   n2["set pm_key, pm_contained, assignment_side_effect, pm_context, pm_stay"]
   n1 --> n2
   c3{"case"}
   n2 --> c3
   b4[["call read-provider-reply"]]
   class b4 flowstep
   c3 -- "pm_contained" --> b4
   n5["set pm_class, pm_exit, pm_also, pm_key, pm_args, assignment_side_effect, …"]
   b4 --> n5
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7[["call answer-facts"]]
   class b7 flowstep
   c6 -- "pm_keys.length #gt; 0" --> b7
   b8(["replace → #123;#123;pm_flow#125;#125;"])
   class b8 endstep
   c6 -- "pm_flow" --> b8
   b9["say: #123;#123;pm_bye#125;#125;"]
   c6 -- "pm_key === 'done'" --> b9
   b10(["replace → provider-menu"])
   class b10 endstep
   c6 -- "pm_exit && pm_exit.again" --> b10
   b11(["replace → #123;#123;pm_exit.flow#125;#125;"])
   class b11 endstep
   c6 -- "pm_exit && pm_exit.flow" --> b11
   b12["say: #123;#123;anythingElse('en', pm_who)#125;#125;"]
   c6 -- "pm_class === 'acknowledged'" --> b12
   b13(["return to host / AI"])
   class b13 endstep
   c6 -- "pm_class === 'unknown'" --> b13
   b14(["dispatch: intent detection"])
   class b14 endstep
   c6 -- "/[a-záéíóúüñ]/i.test(String(cargo.choiceText #124;#124; ''))" --> b14
   b15(["replace → provider-menu"])
   class b15 endstep
   c6 -- "retry !== '1'" --> b15
   b16["say: #123;#123;pm_sorry#125;#125;"]
   c6 -- "else" --> b16
   c17{"case"}
   b7 --> c17
   b9 --> c17
   b12 --> c17
   b16 --> c17
   b18["say: #123;#123;anythingElse('en', pm_who)#125;#125;"]
   c17 -- "pm_close" --> b18
   c19{"case"}
   b18 --> c19
   c17 -- "else" --> c19
   b20(["replace → provider-menu"])
   class b20 endstep
   c19 -- "pm_keys.length #gt; 0 && !pm_close" --> b20
   DONE(["end (back to caller)"])
   class DONE endstep
   c19 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
