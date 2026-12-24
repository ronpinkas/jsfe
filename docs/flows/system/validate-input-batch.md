# ValidateInputBatch

<!-- generated:start -->
**ValidateInputBatch** · `validate-input-batch` · version 2.1.0 · worker (called by other flows) · steps · isolated scope

> Worker: validate dependency-ordered candidates; return accepted, rejected and pending readings before a single commit.

- **Parameters:** 
  - `hits`: 
  - `accepted`: 
  - `rejected`: 
  - `pending`: 
  - `ignored`: 
- **Calls:** [prepare-input](prepare-input.md) (call), [read-form-response](read-form-response.md) (call), [gate-form-answer](gate-form-answer.md) (call), {{vb_h.validator}} (call), {{vb_asks}} (call), {{vb_proposal.prepare}} (call), [validate-input-batch](validate-input-batch.md) (replace)
- **Tools:** none
- **Called by:** [collect-input-accept](collect-input-accept.md), [validate-input-batch](validate-input-batch.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set accepted, rejected, pending, ignored, vb_h"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2["set assignment_side_effect"]
   c1 -- "!vb_h" --> b2
   c3{"case"}
   b2 --> c3
   c1 -- "else" --> c3
   b4(["end (back to caller)"])
   class b4 endstep
   c3 -- "!vb_h" --> b4
   n5["set vb_rest, vb_relevant, vb_ready"]
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7[["call prepare-input"]]
   class b7 flowstep
   c6 -- "vb_ready === true" --> b7
   n8["set vb_values, vb_known, vb_outcome, assignment_side_effect, vb_response"]
   b7 --> n8
   c6 -- "else" --> n8
   c9{"case"}
   n8 --> c9
   b10[["call read-form-response"]]
   class b10 flowstep
   c9 -- "vb_ready === true && vb_h.current && vb_response && !vb_known && !vb_…" --> b10
   n11["set vb_contact"]
   b10 --> n11
   c9 -- "else" --> n11
   c12{"case"}
   n11 --> c12
   b13[["call gate-form-answer"]]
   class b13 flowstep
   c12 -- "vb_contact" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15["set vb_h"]
   c14 -- "vb_contact" --> b15
   c16{"case"}
   b15 --> c16
   c14 -- "else" --> c16
   b17[["call #123;#123;vb_h.validator#125;#125;"]]
   class b17 flowstep
   c16 -- "vb_ready === true && vb_h.validator && !vb_known && !vb_h.invalid && …" --> b17
   c18{"case"}
   b17 --> c18
   c16 -- "else" --> c18
   b19["set assignment_side_effect"]
   c18 -- "cargo.inputCheck && cargo.inputCheck.belongs_to" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21[["call gate-form-answer"]]
   class b21 flowstep
   c20 -- "vb_ready === true && !vb_known && !vb_h.invalid && !(cargo.inputCheck…" --> b21
   n22["set vb_args"]
   b21 --> n22
   c20 -- "else" --> n22
   c23{"case"}
   n22 --> c23
   b24["set vb_rest"]
   c23 -- "vb_args.length" --> b24
   c25{"case"}
   b24 --> c25
   c23 -- "else" --> c25
   b26["set vb_own"]
   c25 -- "vb_args.length" --> b26
   c27{"case"}
   b26 --> c27
   c25 -- "else" --> c27
   b28["set vb_h"]
   c27 -- "vb_own" --> b28
   c29{"case"}
   b28 --> c29
   c27 -- "else" --> c29
   b30["set assignment_side_effect"]
   c29 -- "vb_args.length" --> b30
   c31{"case"}
   b30 --> c31
   c29 -- "else" --> c31
   b32[["call #123;#123;vb_h.validator#125;#125;"]]
   class b32 flowstep
   c31 -- "vb_own && vb_h.validator" --> b32
   n33["set vb_asks"]
   b32 --> n33
   c31 -- "else" --> n33
   c34{"case"}
   n33 --> c34
   b35["set assignment_side_effect"]
   c34 -- "vb_asks === 'answer'" --> b35
   c36{"case"}
   b35 --> c36
   c34 -- "else" --> c36
   b37[["call #123;#123;vb_asks#125;#125;"]]
   class b37 flowstep
   c36 -- "vb_asks && vb_asks !== 'answer'" --> b37
   c38{"case"}
   b37 --> c38
   c36 -- "else" --> c38
   b39["set assignment_side_effect"]
   c38 -- "vb_asks && vb_asks !== 'answer'" --> b39
   n40["set vb_picked"]
   b39 --> n40
   c38 -- "else" --> n40
   c41{"case"}
   n40 --> c41
   b42["set vb_h"]
   c41 -- "vb_picked" --> b42
   c43{"case"}
   b42 --> c43
   c41 -- "else" --> c43
   b44["set assignment_side_effect"]
   c43 -- "vb_picked" --> b44
   c45{"case"}
   b44 --> c45
   c43 -- "else" --> c45
   b46[["call #123;#123;vb_h.validator#125;#125;"]]
   class b46 flowstep
   c45 -- "vb_picked && vb_h.validator" --> b46
   c47{"case"}
   b46 --> c47
   c45 -- "else" --> c47
   b48["set assignment_side_effect"]
   c47 -- "vb_h.refused === true #124;#124; vb_h.incompleteMoney === true" --> b48
   n49["set vb_candidate, vb_proposal, vb_proposal_values, assignment_side_effect"]
   b48 --> n49
   c47 -- "else" --> n49
   c50{"case"}
   n49 --> c50
   b51[["call #123;#123;vb_proposal.prepare#125;#125;"]]
   class b51 flowstep
   c50 -- "vb_proposal && vb_proposal.prepare" --> b51
   n52["set vb_proposal_ok, assignment_side_effect"]
   b51 --> n52
   c50 -- "else" --> n52
   n53(["replace → validate-input-batch"])
   class n53 endstep
   n52 --> n53
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
