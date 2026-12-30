# CollectGeocodedAddress

<!-- generated:start -->
**CollectGeocodedAddress** · `collect-geocoded-address` · version 1.2.0 · worker (called by other flows) · form + steps · isolated scope

> Collect a mailing address in any order, project geocoder evidence, check it with Google Address Validation, and read the complete address back for confirmation.

- **Parameters:** 
  - `given`: given
  - `form_instance`: Internal instance to resume
- **Calls:** [address-zip-prompt](address-zip-prompt.md) (prepare), [address-zip-validate](address-zip-validate.md) (validator), [address-city-prompt](address-city-prompt.md) (prepare), [address-city-validate](address-city-validate.md) (validator), [address-street-prompt](address-street-prompt.md) (prepare), [address-street-validate](address-street-validate.md) (validator), [address-street-accepted](address-street-accepted.md) (after), [address-unit-validate](address-unit-validate.md) (validator), [collect-input-accept](collect-input-accept.md) (call), [run-form](run-form.md) (call), [address-form-validate](address-form-validate.md) (call), {{form_exhaustion.flow}} (reboot), [give-up](give-up.md) (reboot), [collect-geocoded-address](collect-geocoded-address.md) (replace), [confirm-form](confirm-form.md) (call), [collect-geocoded-address-declined](collect-geocoded-address-declined.md) (replace), [form-done](form-done.md) (call)
- **Tools:** none
- **Called by:** [collect-geocoded-address](collect-geocoded-address.md), [collect-geocoded-address-declined](collect-geocoded-address-declined.md), [sched-prepare](sched-prepare.md) (by name)

### Form inputs

```mermaid
flowchart TD
   START(("start"))
   n0[/"zip (ZIP code): digits"\]
   class n0 inputstep
   START --> n0
   n1[/"city (city): when [object Object] · choice"\]
   class n1 inputstep
   n0 --> n1
   n2[/"city_state (city and state): when [object Object] · text"\]
   class n2 inputstep
   n1 --> n2
   n3[/"street (street address): pattern"\]
   class n3 inputstep
   n2 --> n3
   n4[/"unit (apartment or unit): pattern"\]
   class n4 inputstep
   n3 --> n4
   DONE(["end (back to caller)"])
   class DONE endstep
   n4 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set form_internal_resume, form_instance, assignment_side_effect, form_arg…"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call collect-input-accept"]]
   class b2 flowstep
   c1 -- "initial_readings.length #gt; 0" --> b2
   n3[["call run-form"]]
   class n3 flowstep
   b2 --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5(["end (back to caller)"])
   class b5 endstep
   c4 -- "rf_status !== 'complete' #124;#124; !cargo.forms[form_instance]" --> b5
   n6["set form_values, assignment_side_effect"]
   c4 -- "else" --> n6
   n7[["call address-form-validate"]]
   class n7 flowstep
   n6 --> n7
   c8{"case"}
   n7 --> c8
   b9(["end (back to caller)"])
   class b9 endstep
   c8 -- "!cargo.forms[form_instance]" --> b9
   n10["set form_validation"]
   c8 -- "else" --> n10
   c11{"case"}
   n10 --> c11
   b12["set form_exhaustion"]
   c11 -- "form_validation === 'failed'" --> b12
   c13{"case"}
   b12 --> c13
   c11 -- "else" --> c13
   b14(["reboot → #123;#123;form_exhaustion.flow#125;#125;"])
   class b14 endstep
   c13 -- "form_exhaustion" --> b14
   c15{"case"}
   c13 -- "else" --> c15
   b16(["dispatch: intent detection"])
   class b16 endstep
   c15 -- "(form_validation === 'failed') && !!formIncompleteOutcome(cargo,form_…" --> b16
   c17{"case"}
   c15 -- "else" --> c17
   c18{"case"}
   c17 -- "form_validation === 'failed'" --> c18
   c17 -- "else" --> c18
   b19(["reboot → give-up"])
   class b19 endstep
   c18 -- "form_validation === 'failed'" --> b19
   c20{"case"}
   c18 -- "else" --> c20
   b21["set assignment_side_effect"]
   c20 -- "form_validation === 'retry' && cargo.formCheck.message" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   b23(["replace → collect-geocoded-address"])
   class b23 endstep
   c22 -- "form_validation === 'retry'" --> b23
   n24["set address_result, form_should_confirm"]
   c22 -- "else" --> n24
   c25{"case"}
   n24 --> c25
   b26["set form_confirm_q"]
   c25 -- "form_should_confirm === true" --> b26
   c27{"case"}
   b26 --> c27
   c25 -- "else" --> c27
   b28["set form_confirm_q_es"]
   c27 -- "form_should_confirm === true" --> b28
   c29{"case"}
   b28 --> c29
   c27 -- "else" --> c29
   b30["set form_confirm_firmness"]
   c29 -- "form_should_confirm === true" --> b30
   c31{"case"}
   b30 --> c31
   c29 -- "else" --> c31
   b32[["call confirm-form"]]
   class b32 flowstep
   c31 -- "form_should_confirm === true" --> b32
   c33{"case"}
   b32 --> c33
   c31 -- "else" --> c33
   b34["CASE"]
   c33 -- "form_should_confirm === true" --> b34
   c35{"case"}
   b34 --> c35
   c33 -- "else" --> c35
   b36["CASE"]
   c35 -- "form_should_confirm === true" --> b36
   n37["set noop"]
   b36 --> n37
   c35 -- "else" --> n37
   n38[["call form-done"]]
   class n38 flowstep
   n37 --> n38
   DONE(["end (back to caller)"])
   class DONE endstep
   n38 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
