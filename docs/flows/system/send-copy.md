# SendCopy

<!-- generated:start -->
**SendCopy** · `send-copy` · version 1.3.0 · **entry point** (intent detection can start it) · steps · isolated scope

> Asks to be sent something by text or email, whatever it is ('email me that', 'text me the case number', 'send me the receipt', 'can I have that emailed to me', 'send me a copy of this chat', 'mándame eso por mensaje', 'me lo puede mandar por correo'), or asks to continue this conversation on the web or another device ('can I continue this on my computer?', 'send me a link to continue on the web', '¿puedo seguir esto en mi computadora?'). Not: continuing the conversation by text (SwitchToText).

- **Parameters:** 
  - `item`: What the user asks to have sent: the reply or document they name or point to. 'That', 'it', 'this', 'eso' or 'lo que me dijo' is the latest reply; the whole chat, conversation or transcript ('toda la conversación') is the whole conversation; continuing on the web, a computer or another device is the link to continue on the web.
  - `medium` (text / email): How the user asks to have it sent: text for a text message or SMS ('mensaje', 'texto'), email for an email ('correo').
  - `destination`: The phone number or email address the user gave to send it to, as given.
  - `no_closing`: Internal: true when the calling flow continues the conversation itself, so no closing question is asked.
  - `other_destination`: true when the user asks to send it to a different, new or other phone number or email than their own, without saying what it is ('another number', 'a different email', 'otro número', 'a mi otro correo'); false when they give the number or email, or name none.
- **Calls:** [ask-choice](ask-choice.md) (call), [send-copy-destination-answer](send-copy-destination-answer.md) (answer_precheck of ask-choice, answer_precheck), [ask-email](ask-email.md) (call), {{sc_item.sender}} (call), [send-copy](send-copy.md) (replace), [send-text](send-text.md) (call), [send-email-message](send-email-message.md) (call)
- **Tools:** `get-web-chat-link`
- **Called by:** intent detection, [send-copy](send-copy.md), [shopify-ql-product-links](../shopify/shopify-ql-product-links.md) (shopify)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set sc_items"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2["say: I don't have anything to send yet.#123;#123;typeof no_closing !== '…"]
   c1 -- "!sc_items.length" --> b2
   c3{"case"}
   b2 --> c3
   c1 -- "else" --> c3
   b4(["end (back to caller)"])
   class b4 endstep
   c3 -- "!sc_items.length" --> b4
   n5["set sc_key, sc_item, sc_last, sc_last_head, sc_doc_list"]
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7["say: I can send you: #123;#123;sc_doc_list#125;#125;. Tell me which one, and whe…"]
   c6 -- "!sc_item && !sc_last" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9(["end (back to caller)"])
   class b9 endstep
   c8 -- "!sc_item && !sc_last" --> b9
   c10{"case"}
   c8 -- "else" --> c10
   b11["set sc_offer_q"]
   c10 -- "!sc_item" --> b11
   c12{"case"}
   b11 --> c12
   c10 -- "else" --> c12
   b13["set sc_offer_q_es"]
   c12 -- "!sc_item" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15[["call ask-choice sc_offer_q"]]
   class b15 flowstep
   c14 -- "!sc_item" --> b15
   c16{"case"}
   b15 --> c16
   c14 -- "else" --> c16
   b17["set sc_item"]
   c16 -- "!sc_item" --> b17
   c18{"case"}
   b17 --> c18
   c16 -- "else" --> c18
   b19["say: Okay. Tell me what you'd like me to send, for example: text…"]
   c18 -- "!sc_item" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21(["end (back to caller)"])
   class b21 endstep
   c20 -- "!sc_item" --> b21
   n22["set sc_email, sc_phone, sc_medium"]
   c20 -- "else" --> n22
   c23{"case"}
   n22 --> c23
   b24["set sc_medium"]
   c23 -- "sc_item.kind === 'web_link' && !sc_medium && !!cargo.twilioNumber && …" --> b24
   c25{"case"}
   b24 --> c25
   c23 -- "else" --> c25
   b26["set sc_email"]
   c25 -- "sc_item.kind === 'web_link' && !sc_medium && validateEmail(String(car…" --> b26
   c27{"case"}
   b26 --> c27
   c25 -- "else" --> c27
   b28["set sc_medium"]
   c27 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_email" --> b28
   c29{"case"}
   b28 --> c29
   c27 -- "else" --> c29
   b30[/"tool: get-web-chat-link"/]
   class b30 toolstep
   c29 -- "sc_item.kind === 'web_link'" --> b30
   b30f["set sc_link"]
   b30 -- "fails" --> b30f
   c31{"case"}
   b30 --> c31
   b30f --> c31
   c29 -- "else" --> c31
   b32["say: Sorry, I couldn't make a link to continue on the web.#123;#123;type…"]
   c31 -- "sc_item.kind === 'web_link' && !sc_link" --> b32
   c33{"case"}
   b32 --> c33
   c31 -- "else" --> c33
   b34(["end (back to caller)"])
   class b34 endstep
   c33 -- "sc_item.kind === 'web_link' && !sc_link" --> b34
   n35["set sc_content, sc_too_long, sc_media, sc_forced"]
   c33 -- "else" --> n35
   c36{"case"}
   n35 --> c36
   b37["say: That's too long for a text message, so I'll email it."]
   c36 -- "sc_forced === 'email' && sc_too_long" --> b37
   c38{"case"}
   b37 --> c38
   c36 -- "else" --> c38
   b39["say: I can only send that by email, so I'll email it."]
   c38 -- "sc_forced === 'email' && !sc_too_long" --> b39
   c40{"case"}
   b39 --> c40
   c38 -- "else" --> c40
   b41["say: I can only send that by text, so I'll text it."]
   c40 -- "sc_forced === 'text'" --> b41
   n42["set sc_medium, sc_medium_q, sc_medium_q_es"]
   b41 --> n42
   c40 -- "else" --> n42
   c43{"case"}
   n42 --> c43
   b44[["call ask-choice sc_medium_q"]]
   class b44 flowstep
   c43 -- "!sc_medium" --> b44
   c45{"case"}
   b44 --> c45
   c43 -- "else" --> c45
   b46["set sc_medium"]
   c45 -- "!sc_medium" --> b46
   c47{"case"}
   b46 --> c47
   c45 -- "else" --> c47
   b48["set sc_email"]
   c47 -- "sc_medium === 'email' && !sc_email" --> b48
   c49{"case"}
   b48 --> c49
   c47 -- "else" --> c49
   b50["set sc_phone"]
   c49 -- "sc_medium === 'text' && !sc_phone" --> b50
   c51{"case"}
   b50 --> c51
   c49 -- "else" --> c51
   b52["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c51 -- "!sc_medium" --> b52
   c53{"case"}
   b52 --> c53
   c51 -- "else" --> c53
   b54(["end (back to caller)"])
   class b54 endstep
   c53 -- "!sc_medium" --> b54
   n55["set sc_other"]
   c53 -- "else" --> n55
   c56{"case"}
   n55 --> c56
   b57[["call ask-choice What phone number should I text it to?"]]
   class b57 flowstep
   c56 -- "sc_other && sc_medium === 'text'" --> b57
   c58{"case"}
   b57 --> c58
   c56 -- "else" --> c58
   b59["set sc_phone"]
   c58 -- "sc_other && sc_medium === 'text'" --> b59
   c60{"case"}
   b59 --> c60
   c58 -- "else" --> c60
   b61["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c60 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b61
   c62{"case"}
   b61 --> c62
   c60 -- "else" --> c62
   b63(["end (back to caller)"])
   class b63 endstep
   c62 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b63
   c64{"case"}
   c62 -- "else" --> c64
   b65["set assignment_side_effect"]
   c64 -- "sc_other && sc_medium === 'email'" --> b65
   c66{"case"}
   b65 --> c66
   c64 -- "else" --> c66
   b67[["call ask-email"]]
   class b67 flowstep
   c66 -- "sc_other && sc_medium === 'email'" --> b67
   c68{"case"}
   b67 --> c68
   c66 -- "else" --> c68
   b69["set sc_email"]
   c68 -- "sc_other && sc_medium === 'email'" --> b69
   c70{"case"}
   b69 --> c70
   c68 -- "else" --> c70
   b71(["end (back to caller)"])
   class b71 endstep
   c70 -- "sc_other && sc_medium === 'email' && !sc_email" --> b71
   n72["set sc_given"]
   c70 -- "else" --> n72
   c73{"case"}
   n72 --> c73
   b74["set assignment_side_effect"]
   c73 -- "!!sc_item.sender" --> b74
   c75{"case"}
   b74 --> c75
   c73 -- "else" --> c75
   b76[["call #123;#123;sc_item.sender#125;#125;"]]
   class b76 flowstep
   c75 -- "!!sc_item.sender" --> b76
   c77{"case"}
   b76 --> c77
   c75 -- "else" --> c77
   b78["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c77 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b78
   c79{"case"}
   b78 --> c79
   c77 -- "else" --> c79
   b80(["end (back to caller)"])
   class b80 endstep
   c79 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b80
   c81{"case"}
   c79 -- "else" --> c81
   b82(["end (back to caller)"])
   class b82 endstep
   c81 -- "!!sc_item.sender" --> b82
   c83{"case"}
   c81 -- "else" --> c83
   b84["set assignment_side_effect"]
   c83 -- "sc_medium === 'text'" --> b84
   c85{"case"}
   b84 --> c85
   c83 -- "else" --> c85
   b86[["call ask-choice What phone number should I text it to?"]]
   class b86 flowstep
   c85 -- "sc_medium === 'text' && !cargo.textTo" --> b86
   c87{"case"}
   b86 --> c87
   c85 -- "else" --> c87
   b88["set assignment_side_effect"]
   c87 -- "sc_medium === 'text' && !cargo.textTo" --> b88
   c89{"case"}
   b88 --> c89
   c87 -- "else" --> c89
   b90["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c89 -- "sc_medium === 'text' && !cargo.textTo" --> b90
   c91{"case"}
   b90 --> c91
   c89 -- "else" --> c91
   b92(["end (back to caller)"])
   class b92 endstep
   c91 -- "sc_medium === 'text' && !cargo.textTo" --> b92
   c93{"case"}
   c91 -- "else" --> c93
   b94["set assignment_side_effect"]
   c93 -- "sc_medium === 'text'" --> b94
   n95["set sc_to"]
   b94 --> n95
   c93 -- "else" --> n95
   c96{"case"}
   n95 --> c96
   b97["set assignment_side_effect"]
   c96 -- "sc_medium === 'email' && !sc_to" --> b97
   c98{"case"}
   b97 --> c98
   c96 -- "else" --> c98
   b99[["call ask-email"]]
   class b99 flowstep
   c98 -- "sc_medium === 'email' && !sc_to" --> b99
   c100{"case"}
   b99 --> c100
   c98 -- "else" --> c100
   b101["set sc_to"]
   c100 -- "sc_medium === 'email' && !sc_to" --> b101
   c102{"case"}
   b101 --> c102
   c100 -- "else" --> c102
   b103(["end (back to caller)"])
   class b103 endstep
   c102 -- "sc_medium === 'email' && !sc_to" --> b103
   n104["set sc_trusted"]
   c102 -- "else" --> n104
   c105{"case"}
   n104 --> c105
   b106["set sc_warning"]
   c105 -- "!sc_trusted" --> b106
   c107{"case"}
   b106 --> c107
   c105 -- "else" --> c107
   b108["set sc_warning_es"]
   c107 -- "!sc_trusted" --> b108
   c109{"case"}
   b108 --> c109
   c107 -- "else" --> c109
   b110["set sc_target"]
   c109 -- "!sc_trusted" --> b110
   c111{"case"}
   b110 --> c111
   c109 -- "else" --> c111
   b112["set sc_confirm_q"]
   c111 -- "!sc_trusted" --> b112
   c113{"case"}
   b112 --> c113
   c111 -- "else" --> c113
   b114["set sc_confirm_q_es"]
   c113 -- "!sc_trusted" --> b114
   c115{"case"}
   b114 --> c115
   c113 -- "else" --> c115
   b116[["call ask-choice sc_confirm_q"]]
   class b116 flowstep
   c115 -- "!sc_trusted" --> b116
   c117{"case"}
   b116 --> c117
   c115 -- "else" --> c117
   b118["set sc_given"]
   c117 -- "!sc_trusted && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b118
   c119{"case"}
   b118 --> c119
   c117 -- "else" --> c119
   b120["set sc_medium"]
   c119 -- "!sc_trusted && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b120
   c121{"case"}
   b120 --> c121
   c119 -- "else" --> c121
   b122(["replace → send-copy"])
   class b122 endstep
   c121 -- "!sc_trusted && !!sc_given && (sc_medium === 'email' #124;#124; sc_medium === …" --> b122
   c123{"case"}
   c121 -- "else" --> c123
   b124["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c123 -- "!sc_trusted && cargo.choice !== 'yes'" --> b124
   c125{"case"}
   b124 --> c125
   c123 -- "else" --> c125
   b126(["end (back to caller)"])
   class b126 endstep
   c125 -- "!sc_trusted && cargo.choice !== 'yes'" --> b126
   n127["set sc_subject"]
   c125 -- "else" --> n127
   c128{"case"}
   n127 --> c128
   b129[["call send-text"]]
   class b129 flowstep
   c128 -- "sc_medium === 'text'" --> b129
   c130{"case"}
   b129 --> c130
   c128 -- "else" --> c130
   b131[["call send-email-message"]]
   class b131 flowstep
   c130 -- "sc_medium === 'email'" --> b131
   n132["set sc_sent"]
   b131 --> n132
   c130 -- "else" --> n132
   c133{"case"}
   n132 --> c133
   b134["say: Done. I texted it to the number ending in #123;#123;cargo.textTo4#125;#125;…"]
   c133 -- "sc_sent && sc_medium === 'text'" --> b134
   c135{"case"}
   b134 --> c135
   c133 -- "else" --> c135
   b136["say: Done. I emailed it to #123;#123;sc_to#125;#125;.#123;#123;typeof no_closing !== 'un…"]
   c135 -- "sc_sent && sc_medium === 'email'" --> b136
   c137{"case"}
   b136 --> c137
   c135 -- "else" --> c137
   b138["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c137 -- "!sc_sent" --> b138
   c139{"case"}
   b138 --> c139
   c137 -- "else" --> c139
   b140(["end (back to caller)"])
   class b140 endstep
   c139 -- "!sc_sent" --> b140
   DONE(["end (back to caller)"])
   class DONE endstep
   c139 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
