# ValidateOtpCode

<!-- generated:start -->
**ValidateOtpCode** · `validate-otp-code` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Validate a challenge response with explicit bounded retries, alternate-contact handling and tenant callbacks.

- **Parameters:** none
- **Calls:** [contact-support](contact-support.md) (value, by name), [speaker-choices](speaker-choices.md) (call), {{cargo.authOptions.code_validator}} (call), {{cargo.authOptions.answer_handler}} (call), [get-and-validate-otp-code](get-and-validate-otp-code.md) (replace), [authenticate-user](authenticate-user.md) (replace, retry_flow of generic-retry-with-options, retry_flow, by name), [send-otp-email-too](send-otp-email-too.md) (call), {{otp_cancel}} (reboot), [live-agent-requested](live-agent-requested.md) (reboot), [switch-to-text](switch-to-text.md) (reboot), [resend-otp-code](resend-otp-code.md) (call), [generic-retry-with-options](generic-retry-with-options.md) (replace), [speaker-name](speaker-name.md) (call), [verification-failed](verification-failed.md) (reboot)
- **Tools:** `validate-otp`, `send-whatsapp-invite`
- **Called by:** [get-and-validate-otp-code](get-and-validate-otp-code.md) (checked_by), [generic-retry-with-options](generic-retry-with-options.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set auth_retry_code_message, auth_retry_code_message_es, otp_no_phone_mes…"]
   START --> n0
   n1[["call speaker-choices"]]
   class n1 flowstep
   n0 --> n1
   n2["set otp_asked, otp_name_asked, no_code_given, whatsapp_invite_sent, answe…"]
   n1 --> n2
   c3{"case"}
   n2 --> c3
   b4[/"tool: validate-otp"/]
   class b4 toolstep
   c3 -- "!!otp_last_six" --> b4
   b4f["set otp_last_six_ok"]
   b4 -- "fails" --> b4f
   n5["set normalized_otp_code"]
   b4 --> n5
   b4f --> n5
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7[["call #123;#123;cargo.authOptions.code_validator#125;#125;"]]
   class b7 flowstep
   c6 -- "cargo.authOptions && cargo.authOptions.code_validator && String(user_…" --> b7
   n8["set other_account_given, otp_words, wants_other_account"]
   b7 --> n8
   c6 -- "else" --> n8
   c9{"case"}
   n8 --> c9
   b10[["call #123;#123;cargo.authOptions.answer_handler#125;#125;"]]
   class b10 flowstep
   c9 -- "cargo.authOptions && cargo.authOptions.answer_handler && normalized_o…" --> b10
   n11["set otp_where, otp_where_es"]
   b10 --> n11
   c9 -- "else" --> n11
   c12{"case"}
   n11 --> c12
   c13{"case"}
   c12 -- "normalized_otp_code.length !== 6 && !!cargo.otp_cell_number && pickWh…" --> c13
   c12 -- "else" --> c13
   b14[/"tool: validate-otp"/]
   class b14 toolstep
   c13 -- "normalized_otp_code.length === 6 && answer_key !== 'another_account' …" --> b14
   b14f(["replace → get-and-validate-otp-code"])
   class b14f endstep
   b14 -- "fails" --> b14f
   b15(["replace → authenticate-user"])
   class b15 endstep
   c13 -- "wants_other_account" --> b15
   b16[["call send-otp-email-too"]]
   class b16 flowstep
   c13 -- "email_too && normalized_otp_code.length !== 6 && (pickWholeChoice(otp…" --> b16
   b17["say: #123;#123;otp_where#125;#125;"]
   c13 -- "cargo.otpAltSent === true && normalized_otp_code.length !== 6 && pick…" --> b17
   b18(["replace → authenticate-user"])
   class b18 endstep
   c13 -- "!!cargo.otp_cell_number && normalized_otp_code.length !== 6 && pickWh…" --> b18
   b19(["reboot → #123;#123;otp_cancel#125;#125;"])
   class b19 endstep
   c13 -- "isExitRequest(user_choice)" --> b19
   b20(["reboot → live-agent-requested"])
   class b20 endstep
   c13 -- "isAgentRequest(user_choice)" --> b20
   b21(["reboot → switch-to-text"])
   class b21 endstep
   c13 -- "isAnswer(user_choice,'text')" --> b21
   b22[["call resend-otp-code"]]
   class b22 flowstep
   c13 -- "pickWholeChoice(otp_words,[#123;key:'resend',phrases:otp_phrases.resend#125;]…" --> b22
   b23["say: #123;#123;otp_where#125;#125;"]
   c13 -- "pickWholeChoice(otp_words,[#123;key:'cannot_find',phrases:otp_phrases.can…" --> b23
   b24["say: #123;#123;otp_where#125;#125;"]
   c13 -- "pickWholeChoice(otp_words,[#123;key:'another_way',phrases:otp_phrases.ano…" --> b24
   b25["say: No problem. Say TEXT and I'll continue with you by message …"]
   c13 -- "pickWholeChoice(otp_words,[#123;key:'later',phrases:otp_phrases.later#125;]) …" --> b25
   b26["say: I was expecting a 6-digit code. Let's try again."]
   c13 -- "normalized_otp_code.length #gt; 0 && Number(cargo.otpFormatMisses #124;#124; 0)#lt;2" --> b26
   b27(["replace → generic-retry-with-options"])
   class b27 endstep
   c13 -- "pickWholeChoice(otp_words,[#123;key:'noPhone',phrases:otp_phrases.noPhone…" --> b27
   b28["set no_code_given"]
   c13 -- "else" --> b28
   n29["set otp_reply, otp_offers"]
   c13 -- "otp_last_six_ok === true" --> n29
   b14 --> n29
   b16 --> n29
   b17 --> n29
   b22 --> n29
   b23 --> n29
   b24 --> n29
   b25 --> n29
   c13 -- "answer_key === 'code_notice'" --> n29
   b26 --> n29
   c13 -- "normalized_otp_code.length #gt; 0" --> n29
   b28 --> n29
   c30{"case"}
   n29 --> c30
   b31(["dispatch: intent detection"])
   class b31 endstep
   c30 -- "no_code_given" --> b31
   n32["set otp_where, otp_where_es, no_code_given, otp_speaker_kind, otp_speaker…"]
   c30 -- "else" --> n32
   c33{"case"}
   n32 --> c33
   b34[["call speaker-name"]]
   class b34 flowstep
   c33 -- "otp_speaker_kind" --> b34
   n35["set no_code_given"]
   b34 --> n35
   c33 -- "else" --> n35
   c36{"case"}
   n35 --> c36
   c37{"case"}
   c36 -- "!no_code_given && !!cargo.otp_cell_number && otp_reply && otp_reply.k…" --> c37
   c36 -- "else" --> c37
   b38[["call send-otp-email-too"]]
   class b38 flowstep
   c37 -- "!no_code_given && email_too && otp_reply && ['email','resend','cannot…" --> b38
   b39["say: #123;#123;otp_where#125;#125;"]
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'email' && cargo.otp…" --> b39
   b40(["replace → authenticate-user"])
   class b40 endstep
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'email'" --> b40
   b41(["replace → authenticate-user"])
   class b41 endstep
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'another_account'" --> b41
   b42["say: #123;#123;otp_where#125;#125;"]
   c37 -- "!no_code_given && otp_reply && (otp_reply.key === 'where' #124;#124; otp_repl…" --> b42
   b43["say: #123;#123;otp_where#125;#125;"]
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'another_way'" --> b43
   b44["say: Go ahead. Read me the six digits when you have them."]
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'has_code'" --> b44
   b45[["call resend-otp-code"]]
   class b45 flowstep
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'resend'" --> b45
   b46(["reboot → verification-failed"])
   class b46 endstep
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'no_contact'" --> b46
   b47(["replace → generic-retry-with-options"])
   class b47 endstep
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone'" --> b47
   b48["say: I understand. We still need to secure access to your accoun…"]
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'no_other_account'" --> b48
   b49["say: No problem. Say TEXT and I'll continue with you by message …"]
   c37 -- "!no_code_given && otp_reply && otp_reply.key === 'later'" --> b49
   b50(["reboot → live-agent-requested"])
   class b50 endstep
   c37 -- "!no_code_given && otp_reply && otp_reply.key === '__agent'" --> b50
   n51["set noop"]
   b38 --> n51
   b39 --> n51
   b42 --> n51
   b43 --> n51
   b44 --> n51
   b45 --> n51
   b48 --> n51
   b49 --> n51
   c37 -- "else" --> n51
   c52{"case"}
   n51 --> c52
   b53(["reboot → verification-failed"])
   class b53 endstep
   c52 -- "no_code_given && cargo.otpWordMisses #gt;= 6" --> b53
   c54{"case"}
   c52 -- "else" --> c54
   b55["say: Understood. First we need to finish verifying your identity…"]
   c54 -- "no_code_given && otp_reply && String(otp_reply.key #124;#124; '').indexOf('us…" --> b55
   c56{"case"}
   b55 --> c56
   c54 -- "else" --> c56
   b57["say: Let me explain. I sent you a message with a six-digit code …"]
   c56 -- "no_code_given && !(no_code_given && otp_reply && String(otp_reply.key…" --> b57
   n58["set noop"]
   b57 --> n58
   c56 -- "else" --> n58
   c59{"case"}
   n58 --> c59
   b60(["reboot → verification-failed"])
   class b60 endstep
   c59 -- "normalized_otp_code.length !== 6 && cargo.otpFormatMisses #gt;= 3" --> b60
   c61{"case"}
   c59 -- "else" --> c61
   b62(["replace → get-and-validate-otp-code"])
   class b62 endstep
   c61 -- "normalized_otp_code.length !== 6" --> b62
   n63["set noop"]
   c61 -- "else" --> n63
   c64{"case"}
   n63 --> c64
   c65{"case"}
   c64 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMis…" --> c65
   c64 -- "else" --> c65
   b66[["call resend-otp-code"]]
   class b66 flowstep
   c65 -- "cargo.otpFailure === 'expired' #124;#124; cargo.otpFailure === 'missing'" --> b66
   b67(["reboot → verification-failed"])
   class b67 endstep
   c65 -- "cargo.otpFailure === 'mismatch' && cargo.otpMismatches #gt;= 3" --> b67
   b68["say: That code didn't match. Let's try again."]
   c65 -- "else" --> b68
   n69["set invite_text"]
   c65 -- "cargo.otpVerified === true" --> n69
   b66 --> n69
   b68 --> n69
   c70{"case"}
   n69 --> c70
   b71[/"tool: send-whatsapp-invite"/]
   class b71 toolstep
   c70 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch'" --> b71
   b71f["set whatsapp_invite_sent"]
   b71 -- "fails" --> b71f
   c72{"case"}
   b71 --> c72
   b71f --> c72
   c70 -- "else" --> c72
   b73["say: I texted you a WhatsApp link so you can try again on WhatsA…"]
   c72 -- "whatsapp_invite_sent === true" --> b73
   c74{"case"}
   b73 --> c74
   c72 -- "else" --> c74
   b75(["replace → get-and-validate-otp-code"])
   class b75 endstep
   c74 -- "cargo.otpVerified !== true" --> b75
   DONE(["end (back to caller)"])
   class DONE endstep
   c74 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
