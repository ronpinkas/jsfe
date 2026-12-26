# GetCellOrEmail

<!-- generated:start -->
**GetCellOrEmail** · `get-cell-or-email` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Identify a supplied contact or account number; collect missing data through a FORM, with caller-ID eligibility and bounded contact validation.

- **Parameters:** 
  - `retry_flow`: Retry destination
  - `cancel_flow`: Exit destination
  - `cell_number`: Phone already supplied
  - `email`: Email already supplied
  - `acct_number`: Account identifier already supplied
  - `account_pattern`: Tenant account identifier pattern
  - `account_name`: English account identifier label
  - `account_name_es`: Spanish account identifier label
  - `account_shape`: Tenant keypad identifier shapes
  - `intro`: English introduction
  - `intro_es`: Spanish introduction
  - `on_file`: What the contact is on file with, e.g. your booking (default: your account)
  - `on_file_es`: The same in Spanish, e.g. su cita
  - `caller_on_file`: yes, no or unknown caller-ID eligibility
  - `retry_call_type`: Retry destination invocation policy
  - `validate_flow`: Contact existence validator
  - `merge_partials`: Allow split account identifiers
  - `no_account`: The asking flow also serves a customer who has no account: saying so ends the question with cargo.contactKind no_account and no contact (default: the question is asked again)
  - `to_reach`: The contact is only how the caller is reached: the question and its retries ask for a phone or email where we can reach them, not one on an account (default: one on the account)
  - `parent_form`: Owning task FORM instance
  - `contact_options`: Internal options across protocol transitions
  - `retrying`: Retry-menu continuation
  - `gce_partial`: Internal split identifier continuation
  - `gce_rejected`: Internal rejected contact continuation
  - `gce_missed`: Internal misread contact continuation
  - `gce_alternative`: Internal: another contact from the same answer, tried after one not on file
- **Calls:** [authenticate-user](authenticate-user.md) (value, by name), [contact-support](contact-support.md) (value, by name), [collect-service-answer](collect-service-answer.md) (call), [get-cell-or-email](get-cell-or-email.md) (replace), [contact-split-failed](contact-split-failed.md) (replace), [live-agent-requested](live-agent-requested.md) (reboot), {{contact_options.cancel_flow}} (reboot), [contact-caller-declined](contact-caller-declined.md) (replace), [contact-misread](contact-misread.md) (replace), [switch-to-text](switch-to-text.md) (reboot), {{contact_options.validate_flow}} (call), [contact-not-on-file](contact-not-on-file.md) (replace)
- **Tools:** none
- **Called by:** [authenticate-user](authenticate-user.md), [get-cell-or-email](get-cell-or-email.md), [contact-caller-declined](contact-caller-declined.md), [contact-split-failed](contact-split-failed.md), [contact-not-on-file](contact-not-on-file.md), [contact-misread](contact-misread.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set contact_new_question, contact_options"]
   START --> n0
   c1{"case"}
   n0 --> c1
   c2{"case"}
   c1 -- "!gce_rejected" --> c2
   c1 -- "else" --> c2
   n3["set contact_partial"]
   c2 -- "!gce_missed" --> n3
   c2 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   n5["set contact_allowed, contact_prefill, contact_profiles, contact_keypad, c…"]
   c4 -- "!contact_partial" --> n5
   c4 -- "else" --> n5
   n6[["call collect-service-answer"]]
   class n6 flowstep
   n5 --> n6
   n7["set contact_text, contact_digits"]
   n6 --> n7
   c8{"case"}
   n7 --> c8
   c9{"case"}
   c8 -- "contact_options.merge_partials && contact_digits && (contact_options.…" --> c9
   c8 -- "else" --> c9
   b10(["replace → get-cell-or-email"])
   class b10 endstep
   c9 -- "!!cargo.gcePartial" --> b10
   c11{"case"}
   c9 -- "else" --> c11
   b12(["replace → contact-split-failed"])
   class b12 endstep
   c11 -- "contact_partial && contact_digits.length #gt; (contact_options.account_s…" --> b12
   n13["set contact_id, contact_phone, contact_mail, contact_kind, contact_named_…"]
   c11 -- "else" --> n13
   c14{"case"}
   n13 --> c14
   b15(["reboot → live-agent-requested"])
   class b15 endstep
   c14 -- "contact_kind === 'agent'" --> b15
   b16(["reboot → #123;#123;contact_options.cancel_flow#125;#125;"])
   class b16 endstep
   c14 -- "contact_kind === 'exit'" --> b16
   b17(["replace → contact-caller-declined"])
   class b17 endstep
   c14 -- "contact_kind === 'decline'" --> b17
   b18(["replace → get-cell-or-email"])
   class b18 endstep
   c14 -- "contact_kind === 'names_account'" --> b18
   b19(["replace → get-cell-or-email"])
   class b19 endstep
   c14 -- "contact_kind === 'names_contact'" --> b19
   b20(["replace → contact-misread"])
   class b20 endstep
   c14 -- "contact_kind === 'international'" --> b20
   b21(["replace → contact-misread"])
   class b21 endstep
   c14 -- "contact_kind === 'invalid_account'" --> b21
   b22(["replace → contact-misread"])
   class b22 endstep
   c14 -- "contact_kind === 'invalid_number'" --> b22
   b23(["replace → contact-misread"])
   class b23 endstep
   c14 -- "contact_kind === 'invalid_email'" --> b23
   b24(["replace → get-cell-or-email"])
   class b24 endstep
   c14 -- "contact_kind === 'unmapped' && !!(acct_number #124;#124; cell_number #124;#124; email)" --> b24
   b25(["dispatch: intent detection"])
   class b25 endstep
   c14 -- "contact_kind === 'unmapped'" --> b25
   b26(["replace → contact-misread"])
   class b26 endstep
   c14 -- "contact_kind === 'invalid'" --> b26
   n27["set contact_rank_kind, contact_rank_options, contact_rank_first, contact_…"]
   c14 -- "else" --> n27
   c28{"case"}
   n27 --> c28
   b29(["replace → get-cell-or-email"])
   class b29 endstep
   c28 -- "contact_rank_kind === 'gives_contact' && !!contact_given" --> b29
   b30(["replace → contact-misread"])
   class b30 endstep
   c28 -- "contact_rank_kind === 'gives_contact'" --> b30
   b31(["reboot → live-agent-requested"])
   class b31 endstep
   c28 -- "contact_rank_kind === '__agent'" --> b31
   b32(["reboot → #123;#123;contact_options.cancel_flow#125;#125;"])
   class b32 endstep
   c28 -- "contact_rank_kind === 'exit'" --> b32
   b33(["reboot → switch-to-text"])
   class b33 endstep
   c28 -- "contact_rank_kind === 'text'" --> b33
   b34(["replace → get-cell-or-email"])
   class b34 endstep
   c28 -- "contact_rank_first" --> b34
   b35(["replace → contact-misread"])
   class b35 endstep
   c28 -- "contact_kind === 'unmapped'" --> b35
   c36{"case"}
   c28 -- "contact_rank_kind === 'no_account'" --> c36
   c28 -- "else" --> c36
   b37(["end (back to caller)"])
   class b37 endstep
   c36 -- "contact_rank_kind === 'no_account'" --> b37
   n38["set acct_number, cell_number, email, contact_pending_index"]
   c36 -- "else" --> n38
   c39{"case"}
   n38 --> c39
   n40["set contact_check_key"]
   c39 -- "contact_new_question && contact_pending_index #lt; 0 && !(gce_alternativ…" --> n40
   c39 -- "else" --> n40
   c41{"case"}
   n40 --> c41
   b42[["call #123;#123;contact_options.validate_flow#125;#125;"]]
   class b42 flowstep
   c41 -- "contact_check_key && !cargo.contactCheck" --> b42
   n43["set contact_next, contact_alt_cell, contact_alt_mail"]
   b42 --> n43
   c41 -- "else" --> n43
   c44{"case"}
   n43 --> c44
   c45{"case"}
   c44 -- "!!contact_next" --> c45
   c44 -- "else" --> c45
   b46(["replace → get-cell-or-email"])
   class b46 endstep
   c45 -- "!!contact_next" --> b46
   n47["set contact_error, contact_error_es"]
   c45 -- "else" --> n47
   c48{"case"}
   n47 --> c48
   b49(["replace → contact-not-on-file"])
   class b49 endstep
   c48 -- "cargo.contactCheck === #quot;none#quot;" --> b49
   DONE(["end (back to caller)"])
   class DONE endstep
   c48 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
