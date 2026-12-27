# ValidateOtpCode

<!-- generated:start -->
**ValidateOtpCode** · `validate-otp-code` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Validate a challenge response with explicit bounded retries, alternate-contact handling and tenant callbacks.

- **Parameters:** none
- **Calls:** [contact-support](contact-support.md) (value, by name), {{cargo.authOptions.code_validator}} (call), {{cargo.authOptions.answer_handler}} (call), [get-and-validate-otp-code](get-and-validate-otp-code.md) (replace), [authenticate-user](authenticate-user.md) (replace, retry_flow of generic-retry-with-options, retry_flow, by name), [send-otp-email-too](send-otp-email-too.md) (call), {{otp_cancel}} (reboot), [live-agent-requested](live-agent-requested.md) (reboot), [switch-to-text](switch-to-text.md) (reboot), [resend-otp-code](resend-otp-code.md) (call), [generic-retry-with-options](generic-retry-with-options.md) (replace), [verification-failed](verification-failed.md) (reboot)
- **Tools:** `validate-otp`, `send-whatsapp-invite`
- **Called by:** [get-and-validate-otp-code](get-and-validate-otp-code.md) (checked_by), [generic-retry-with-options](generic-retry-with-options.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set auth_retry_code_message, auth_retry_code_message_es, otp_no_phone_mes…"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: validate-otp"/]
   class b2 toolstep
   c1 -- "!!otp_last_six" --> b2
   b2f["set otp_last_six_ok"]
   b2 -- "fails" --> b2f
   n3["set normalized_otp_code"]
   b2 --> n3
   b2f --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5[["call #123;#123;cargo.authOptions.code_validator#125;#125;"]]
   class b5 flowstep
   c4 -- "cargo.authOptions && cargo.authOptions.code_validator && String(user_…" --> b5
   n6["set other_account_given, otp_words, wants_other_account"]
   b5 --> n6
   c4 -- "else" --> n6
   c7{"case"}
   n6 --> c7
   b8[["call #123;#123;cargo.authOptions.answer_handler#125;#125;"]]
   class b8 flowstep
   c7 -- "cargo.authOptions && cargo.authOptions.answer_handler && normalized_o…" --> b8
   n9["set otp_where, otp_where_es"]
   b8 --> n9
   c7 -- "else" --> n9
   c10{"case"}
   n9 --> c10
   c11{"case"}
   c10 -- "normalized_otp_code.length !== 6 && !!cargo.otp_cell_number && pickWh…" --> c11
   c10 -- "else" --> c11
   b12[/"tool: validate-otp"/]
   class b12 toolstep
   c11 -- "normalized_otp_code.length === 6 && answer_key !== 'another_account' …" --> b12
   b12f(["replace → get-and-validate-otp-code"])
   class b12f endstep
   b12 -- "fails" --> b12f
   b13(["replace → authenticate-user"])
   class b13 endstep
   c11 -- "wants_other_account" --> b13
   b14[["call send-otp-email-too"]]
   class b14 flowstep
   c11 -- "email_too && normalized_otp_code.length !== 6 && (pickWholeChoice(otp…" --> b14
   b15["say: #123;#123;otp_where#125;#125;"]
   c11 -- "cargo.otpAltSent === true && normalized_otp_code.length !== 6 && pick…" --> b15
   b16(["replace → authenticate-user"])
   class b16 endstep
   c11 -- "!!cargo.otp_cell_number && normalized_otp_code.length !== 6 && pickWh…" --> b16
   b17(["reboot → #123;#123;otp_cancel#125;#125;"])
   class b17 endstep
   c11 -- "isExitRequest(user_choice)" --> b17
   b18(["reboot → live-agent-requested"])
   class b18 endstep
   c11 -- "isAgentRequest(user_choice)" --> b18
   b19(["reboot → switch-to-text"])
   class b19 endstep
   c11 -- "isAnswer(user_choice,'text')" --> b19
   b20[["call resend-otp-code"]]
   class b20 flowstep
   c11 -- "pickWholeChoice(otp_words,[#123;key:'resend',phrases:otp_phrases.resend#125;]…" --> b20
   b21["say: #123;#123;otp_where#125;#125;"]
   c11 -- "pickWholeChoice(otp_words,[#123;key:'cannot_find',phrases:otp_phrases.can…" --> b21
   b22["say: #123;#123;otp_where#125;#125;"]
   c11 -- "pickWholeChoice(otp_words,[#123;key:'another_way',phrases:otp_phrases.ano…" --> b22
   b23["say: No problem. Say TEXT and I'll continue with you by message …"]
   c11 -- "pickWholeChoice(otp_words,[#123;key:'later',phrases:otp_phrases.later#125;]) …" --> b23
   b24["say: I was expecting a 6-digit code. Let's try again."]
   c11 -- "normalized_otp_code.length #gt; 0 && Number(cargo.otpFormatMisses #124;#124; 0)#lt;2" --> b24
   b25["say: #123;#123;otp_where#125;#125;"]
   c11 -- "cargo.otpAltSent === true && pickWholeChoice(otp_words,[#123;key:'noPhone…" --> b25
   b26(["replace → generic-retry-with-options"])
   class b26 endstep
   c11 -- "pickWholeChoice(otp_words,[#123;key:'noPhone',phrases:otp_phrases.noPhone…" --> b26
   b27["set no_code_given"]
   c11 -- "else" --> b27
   n28["set otp_reply, otp_offers"]
   c11 -- "otp_last_six_ok === true" --> n28
   b12 --> n28
   b14 --> n28
   b15 --> n28
   b20 --> n28
   b21 --> n28
   b22 --> n28
   b23 --> n28
   c11 -- "answer_key === 'code_notice'" --> n28
   b24 --> n28
   c11 -- "normalized_otp_code.length #gt; 0" --> n28
   b25 --> n28
   b27 --> n28
   c29{"case"}
   n28 --> c29
   b30(["dispatch: intent detection"])
   class b30 endstep
   c29 -- "no_code_given" --> b30
   n31["set otp_where, otp_where_es, no_code_given"]
   c29 -- "else" --> n31
   c32{"case"}
   n31 --> c32
   c33{"case"}
   c32 -- "!no_code_given && !!cargo.otp_cell_number && otp_reply && otp_reply.k…" --> c33
   c32 -- "else" --> c33
   b34[["call send-otp-email-too"]]
   class b34 flowstep
   c33 -- "!no_code_given && email_too && otp_reply && ['email','resend','cannot…" --> b34
   b35["say: #123;#123;otp_where#125;#125;"]
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'email' && cargo.otp…" --> b35
   b36(["replace → authenticate-user"])
   class b36 endstep
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'email'" --> b36
   b37(["replace → authenticate-user"])
   class b37 endstep
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'another_account'" --> b37
   b38["say: #123;#123;otp_where#125;#125;"]
   c33 -- "!no_code_given && otp_reply && (otp_reply.key === 'where' #124;#124; otp_repl…" --> b38
   b39["say: #123;#123;otp_where#125;#125;"]
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'another_way'" --> b39
   b40["say: Go ahead. Read me the six digits when you have them."]
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'has_code'" --> b40
   b41[["call resend-otp-code"]]
   class b41 flowstep
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'resend'" --> b41
   b42(["reboot → verification-failed"])
   class b42 endstep
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'no_contact'" --> b42
   b43["say: #123;#123;otp_where#125;#125;"]
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone' && cargo.…" --> b43
   b44(["replace → generic-retry-with-options"])
   class b44 endstep
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone'" --> b44
   b45["say: I understand. We still need to secure access to your accoun…"]
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'no_other_account'" --> b45
   b46["say: No problem. Say TEXT and I'll continue with you by message …"]
   c33 -- "!no_code_given && otp_reply && otp_reply.key === 'later'" --> b46
   b47(["reboot → live-agent-requested"])
   class b47 endstep
   c33 -- "!no_code_given && otp_reply && otp_reply.key === '__agent'" --> b47
   n48["set noop"]
   b34 --> n48
   b35 --> n48
   b38 --> n48
   b39 --> n48
   b40 --> n48
   b41 --> n48
   b43 --> n48
   b45 --> n48
   b46 --> n48
   c33 -- "else" --> n48
   c49{"case"}
   n48 --> c49
   b50(["reboot → verification-failed"])
   class b50 endstep
   c49 -- "no_code_given && cargo.otpWordMisses #gt;= 6" --> b50
   c51{"case"}
   c49 -- "else" --> c51
   b52["say: Understood. First we need to finish verifying your identity…"]
   c51 -- "no_code_given && otp_reply && String(otp_reply.key #124;#124; '').indexOf('us…" --> b52
   c53{"case"}
   b52 --> c53
   c51 -- "else" --> c53
   b54["say: Let me explain. I sent you a message with a six-digit code …"]
   c53 -- "no_code_given && !(no_code_given && otp_reply && String(otp_reply.key…" --> b54
   n55["set noop"]
   b54 --> n55
   c53 -- "else" --> n55
   c56{"case"}
   n55 --> c56
   b57(["reboot → verification-failed"])
   class b57 endstep
   c56 -- "normalized_otp_code.length !== 6 && cargo.otpFormatMisses #gt;= 3" --> b57
   c58{"case"}
   c56 -- "else" --> c58
   b59(["replace → get-and-validate-otp-code"])
   class b59 endstep
   c58 -- "normalized_otp_code.length !== 6" --> b59
   n60["set noop"]
   c58 -- "else" --> n60
   c61{"case"}
   n60 --> c61
   c62{"case"}
   c61 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMis…" --> c62
   c61 -- "else" --> c62
   b63[["call resend-otp-code"]]
   class b63 flowstep
   c62 -- "cargo.otpFailure === 'expired' #124;#124; cargo.otpFailure === 'missing'" --> b63
   b64(["reboot → verification-failed"])
   class b64 endstep
   c62 -- "cargo.otpFailure === 'mismatch' && cargo.otpMismatches #gt;= 3" --> b64
   b65["say: That code didn't match. Let's try again."]
   c62 -- "else" --> b65
   n66["set invite_text"]
   c62 -- "cargo.otpVerified === true" --> n66
   b63 --> n66
   b65 --> n66
   c67{"case"}
   n66 --> c67
   b68[/"tool: send-whatsapp-invite"/]
   class b68 toolstep
   c67 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch'" --> b68
   b68f["set whatsapp_invite_sent"]
   b68 -- "fails" --> b68f
   c69{"case"}
   b68 --> c69
   b68f --> c69
   c67 -- "else" --> c69
   b70["say: I texted you a WhatsApp link so you can try again on WhatsA…"]
   c69 -- "whatsapp_invite_sent === true" --> b70
   c71{"case"}
   b70 --> c71
   c69 -- "else" --> c71
   b72(["replace → get-and-validate-otp-code"])
   class b72 endstep
   c71 -- "cargo.otpVerified !== true" --> b72
   DONE(["end (back to caller)"])
   class DONE endstep
   c71 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
