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
   b24(["dispatch: intent detection"])
   class b24 endstep
   c14 -- "contact_kind === 'unmapped'" --> b24
   b25(["replace → contact-misread"])
   class b25 endstep
   c14 -- "contact_kind === 'invalid'" --> b25
   n26["set contact_rank_kind, contact_rank_options, contact_rank_first, contact_…"]
   c14 -- "else" --> n26
   c27{"case"}
   n26 --> c27
   b28(["replace → get-cell-or-email"])
   class b28 endstep
   c27 -- "contact_rank_kind === 'gives_contact' && !!contact_given" --> b28
   b29(["replace → contact-misread"])
   class b29 endstep
   c27 -- "contact_rank_kind === 'gives_contact'" --> b29
   b30(["reboot → live-agent-requested"])
   class b30 endstep
   c27 -- "contact_rank_kind === '__agent'" --> b30
   b31(["reboot → #123;#123;contact_options.cancel_flow#125;#125;"])
   class b31 endstep
   c27 -- "contact_rank_kind === 'exit'" --> b31
   b32(["reboot → switch-to-text"])
   class b32 endstep
   c27 -- "contact_rank_kind === 'text'" --> b32
   b33(["replace → get-cell-or-email"])
   class b33 endstep
   c27 -- "contact_rank_first" --> b33
   b34(["replace → contact-misread"])
   class b34 endstep
   c27 -- "contact_kind === 'unmapped'" --> b34
   c35{"case"}
   c27 -- "contact_rank_kind === 'no_account'" --> c35
   c27 -- "else" --> c35
   b36(["end (back to caller)"])
   class b36 endstep
   c35 -- "contact_rank_kind === 'no_account'" --> b36
   n37["set acct_number, cell_number, email, contact_pending_index"]
   c35 -- "else" --> n37
   c38{"case"}
   n37 --> c38
   n39["set contact_check_key"]
   c38 -- "contact_new_question && contact_pending_index #lt; 0 && !(gce_alternativ…" --> n39
   c38 -- "else" --> n39
   c40{"case"}
   n39 --> c40
   b41[["call #123;#123;contact_options.validate_flow#125;#125;"]]
   class b41 flowstep
   c40 -- "contact_check_key && !cargo.contactCheck" --> b41
   n42["set contact_next, contact_alt_cell, contact_alt_mail"]
   b41 --> n42
   c40 -- "else" --> n42
   c43{"case"}
   n42 --> c43
   c44{"case"}
   c43 -- "!!contact_next" --> c44
   c43 -- "else" --> c44
   b45(["replace → get-cell-or-email"])
   class b45 endstep
   c44 -- "!!contact_next" --> b45
   n46["set contact_error, contact_error_es"]
   c44 -- "else" --> n46
   c47{"case"}
   n46 --> c47
   b48(["replace → contact-not-on-file"])
   class b48 endstep
   c47 -- "cargo.contactCheck === #quot;none#quot;" --> b48
   DONE(["end (back to caller)"])
   class DONE endstep
   c47 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
