# ValidateInputBatch

<!-- generated:start -->
**ValidateInputBatch** · `validate-input-batch` · version 2.0.0 · worker (called by other flows) · steps · isolated scope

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
   b19[["call gate-form-answer"]]
   class b19 flowstep
   c18 -- "vb_ready === true && !vb_known && !vb_h.invalid && formAnswerNeedsGat…" --> b19
   n20["set vb_asks"]
   b19 --> n20
   c18 -- "else" --> n20
   c21{"case"}
   n20 --> c21
   b22["set assignment_side_effect"]
   c21 -- "vb_asks === 'answer'" --> b22
   c23{"case"}
   b22 --> c23
   c21 -- "else" --> c23
   b24[["call #123;#123;vb_asks#125;#125;"]]
   class b24 flowstep
   c23 -- "vb_asks && vb_asks !== 'answer'" --> b24
   c25{"case"}
   b24 --> c25
   c23 -- "else" --> c25
   b26["set assignment_side_effect"]
   c25 -- "vb_asks && vb_asks !== 'answer'" --> b26
   n27["set vb_picked"]
   b26 --> n27
   c25 -- "else" --> n27
   c28{"case"}
   n27 --> c28
   b29["set vb_h"]
   c28 -- "vb_picked" --> b29
   c30{"case"}
   b29 --> c30
   c28 -- "else" --> c30
   b31["set assignment_side_effect"]
   c30 -- "vb_picked" --> b31
   c32{"case"}
   b31 --> c32
   c30 -- "else" --> c32
   b33[["call #123;#123;vb_h.validator#125;#125;"]]
   class b33 flowstep
   c32 -- "vb_picked && vb_h.validator" --> b33
   c34{"case"}
   b33 --> c34
   c32 -- "else" --> c34
   b35["set assignment_side_effect"]
   c34 -- "vb_h.refused === true #124;#124; vb_h.incompleteMoney === true" --> b35
   n36["set vb_candidate, vb_proposal, vb_proposal_values, assignment_side_effect"]
   b35 --> n36
   c34 -- "else" --> n36
   c37{"case"}
   n36 --> c37
   b38[["call #123;#123;vb_proposal.prepare#125;#125;"]]
   class b38 flowstep
   c37 -- "vb_proposal && vb_proposal.prepare" --> b38
   n39["set vb_proposal_ok, assignment_side_effect"]
   b38 --> n39
   c37 -- "else" --> n39
   n40(["replace → validate-input-batch"])
   class n40 endstep
   n39 --> n40
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
