# SendCopy

<!-- generated:start -->
**SendCopy** · `send-copy` · version 1.5.0 · **entry point** (intent detection can start it) · steps · isolated scope

> Asks to be sent something by text or email, whatever it is ('email me that', 'text me the case number', 'send me the receipt', 'can I have that emailed to me', 'send me a copy of this chat', 'mándame eso por mensaje', 'me lo puede mandar por correo'), or asks to continue this conversation on the web or another device ('can I continue this on my computer?', 'send me a link to continue on the web', '¿puedo seguir esto en mi computadora?'). Not: continuing the conversation by text (SwitchToText).

- **Parameters:** 
  - `item`: What the user asks to have sent: the reply or document they name or point to. 'That', 'it', 'this', 'eso' or 'lo que me dijo' is the latest reply; the whole chat, conversation or transcript ('toda la conversación') is the whole conversation; continuing on the web, a computer or another device is the link to continue on the web. A named document that is none of these values is no value.
  - `medium` (text / email): How the user asks to have it sent: text for a text message or SMS ('mensaje', 'texto'), email for an email ('correo').
  - `destination`: The phone number or email address the user gave to send it to, as given.
  - `unavailable`: true when what the user asks for, also when they only name it ('receipt of purchase', 'mi contrato'), is none of item's values: a document this conversation did not produce. false when they point to something said ('that', 'it') or it is one of item's values.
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
   b7["set sc_offered"]
   c6 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9["say: I can't send that from here.#123;#123;sc_offered ? ' I can send you…"]
   c8 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b9
   c10{"case"}
   b9 --> c10
   c8 -- "else" --> c10
   b11(["end (back to caller)"])
   class b11 endstep
   c10 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b11
   c12{"case"}
   c10 -- "else" --> c12
   b13["say: I can send you: #123;#123;sc_doc_list#125;#125;. Tell me which one, and whe…"]
   c12 -- "!sc_item && !sc_last" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15(["end (back to caller)"])
   class b15 endstep
   c14 -- "!sc_item && !sc_last" --> b15
   c16{"case"}
   c14 -- "else" --> c16
   b17["set sc_offer_q"]
   c16 -- "!sc_item" --> b17
   c18{"case"}
   b17 --> c18
   c16 -- "else" --> c18
   b19["set sc_offer_q_es"]
   c18 -- "!sc_item" --> b19
   c20{"case"}
   b19 --> c20
   c18 -- "else" --> c20
   b21[["call ask-choice sc_offer_q"]]
   class b21 flowstep
   c20 -- "!sc_item" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   b23["set sc_item"]
   c22 -- "!sc_item" --> b23
   c24{"case"}
   b23 --> c24
   c22 -- "else" --> c24
   b25["say: Okay. Tell me what you'd like me to send, for example: text…"]
   c24 -- "!sc_item" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27(["end (back to caller)"])
   class b27 endstep
   c26 -- "!sc_item" --> b27
   n28["set sc_email, sc_phone, sc_medium, sc_on_file, sc_account_email"]
   c26 -- "else" --> n28
   c29{"case"}
   n28 --> c29
   b30["set sc_medium"]
   c29 -- "sc_item.kind === 'web_link' && !sc_medium && !!cargo.twilioNumber && …" --> b30
   c31{"case"}
   b30 --> c31
   c29 -- "else" --> c31
   b32["set sc_email"]
   c31 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_on_file" --> b32
   c33{"case"}
   b32 --> c33
   c31 -- "else" --> c33
   b34["set sc_medium"]
   c33 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_email" --> b34
   c35{"case"}
   b34 --> c35
   c33 -- "else" --> c35
   b36[/"tool: get-web-chat-link"/]
   class b36 toolstep
   c35 -- "sc_item.kind === 'web_link'" --> b36
   b36f["set sc_link"]
   b36 -- "fails" --> b36f
   c37{"case"}
   b36 --> c37
   b36f --> c37
   c35 -- "else" --> c37
   b38["say: Sorry, I couldn't make a link to continue on the web.#123;#123;type…"]
   c37 -- "sc_item.kind === 'web_link' && !sc_link" --> b38
   c39{"case"}
   b38 --> c39
   c37 -- "else" --> c39
   b40(["end (back to caller)"])
   class b40 endstep
   c39 -- "sc_item.kind === 'web_link' && !sc_link" --> b40
   n41["set sc_content, sc_too_long, sc_media, sc_forced"]
   c39 -- "else" --> n41
   c42{"case"}
   n41 --> c42
   b43["say: That's too long for a text message, so I'll email it."]
   c42 -- "sc_forced === 'email' && sc_too_long" --> b43
   c44{"case"}
   b43 --> c44
   c42 -- "else" --> c44
   b45["say: I can only send that by email, so I'll email it."]
   c44 -- "sc_forced === 'email' && !sc_too_long" --> b45
   c46{"case"}
   b45 --> c46
   c44 -- "else" --> c46
   b47["say: I can only send that by text, so I'll text it."]
   c46 -- "sc_forced === 'text'" --> b47
   n48["set sc_medium, sc_medium_q, sc_medium_q_es"]
   b47 --> n48
   c46 -- "else" --> n48
   c49{"case"}
   n48 --> c49
   b50[["call ask-choice sc_medium_q"]]
   class b50 flowstep
   c49 -- "!sc_medium" --> b50
   c51{"case"}
   b50 --> c51
   c49 -- "else" --> c51
   b52["set sc_medium"]
   c51 -- "!sc_medium" --> b52
   c53{"case"}
   b52 --> c53
   c51 -- "else" --> c53
   b54["set sc_email"]
   c53 -- "sc_medium === 'email' && !sc_email" --> b54
   c55{"case"}
   b54 --> c55
   c53 -- "else" --> c55
   b56["set sc_phone"]
   c55 -- "sc_medium === 'text' && !sc_phone" --> b56
   c57{"case"}
   b56 --> c57
   c55 -- "else" --> c57
   b58["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c57 -- "!sc_medium" --> b58
   c59{"case"}
   b58 --> c59
   c57 -- "else" --> c59
   b60(["end (back to caller)"])
   class b60 endstep
   c59 -- "!sc_medium" --> b60
   n61["set sc_other"]
   c59 -- "else" --> n61
   c62{"case"}
   n61 --> c62
   b63[["call ask-choice What phone number should I text it to?"]]
   class b63 flowstep
   c62 -- "sc_other && sc_medium === 'text'" --> b63
   c64{"case"}
   b63 --> c64
   c62 -- "else" --> c64
   b65["set sc_phone"]
   c64 -- "sc_other && sc_medium === 'text'" --> b65
   c66{"case"}
   b65 --> c66
   c64 -- "else" --> c66
   b67["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c66 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b67
   c68{"case"}
   b67 --> c68
   c66 -- "else" --> c68
   b69(["end (back to caller)"])
   class b69 endstep
   c68 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b69
   c70{"case"}
   c68 -- "else" --> c70
   b71["set assignment_side_effect"]
   c70 -- "sc_other && sc_medium === 'email'" --> b71
   c72{"case"}
   b71 --> c72
   c70 -- "else" --> c72
   b73[["call ask-email"]]
   class b73 flowstep
   c72 -- "sc_other && sc_medium === 'email'" --> b73
   c74{"case"}
   b73 --> c74
   c72 -- "else" --> c74
   b75["set sc_email"]
   c74 -- "sc_other && sc_medium === 'email'" --> b75
   c76{"case"}
   b75 --> c76
   c74 -- "else" --> c76
   b77["set sc_read_back"]
   c76 -- "sc_other && sc_medium === 'email'" --> b77
   c78{"case"}
   b77 --> c78
   c76 -- "else" --> c78
   b79["say: Sorry, I couldn't read that email address, so I didn't send…"]
   c78 -- "sc_other && sc_medium === 'email' && !sc_email" --> b79
   c80{"case"}
   b79 --> c80
   c78 -- "else" --> c80
   b81(["end (back to caller)"])
   class b81 endstep
   c80 -- "sc_other && sc_medium === 'email' && !sc_email" --> b81
   n82["set sc_given"]
   c80 -- "else" --> n82
   c83{"case"}
   n82 --> c83
   b84["set assignment_side_effect"]
   c83 -- "!!sc_item.sender" --> b84
   c85{"case"}
   b84 --> c85
   c83 -- "else" --> c85
   b86[["call #123;#123;sc_item.sender#125;#125;"]]
   class b86 flowstep
   c85 -- "!!sc_item.sender" --> b86
   c87{"case"}
   b86 --> c87
   c85 -- "else" --> c87
   b88["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c87 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b88
   c89{"case"}
   b88 --> c89
   c87 -- "else" --> c89
   b90(["end (back to caller)"])
   class b90 endstep
   c89 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b90
   c91{"case"}
   c89 -- "else" --> c91
   b92(["end (back to caller)"])
   class b92 endstep
   c91 -- "!!sc_item.sender" --> b92
   c93{"case"}
   c91 -- "else" --> c93
   b94["set assignment_side_effect"]
   c93 -- "sc_medium === 'text'" --> b94
   c95{"case"}
   b94 --> c95
   c93 -- "else" --> c95
   b96[["call ask-choice What phone number should I text it to?"]]
   class b96 flowstep
   c95 -- "sc_medium === 'text' && !cargo.textTo" --> b96
   c97{"case"}
   b96 --> c97
   c95 -- "else" --> c97
   b98["set assignment_side_effect"]
   c97 -- "sc_medium === 'text' && !cargo.textTo" --> b98
   c99{"case"}
   b98 --> c99
   c97 -- "else" --> c99
   b100["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c99 -- "sc_medium === 'text' && !cargo.textTo" --> b100
   c101{"case"}
   b100 --> c101
   c99 -- "else" --> c101
   b102(["end (back to caller)"])
   class b102 endstep
   c101 -- "sc_medium === 'text' && !cargo.textTo" --> b102
   c103{"case"}
   c101 -- "else" --> c103
   b104["set assignment_side_effect"]
   c103 -- "sc_medium === 'text'" --> b104
   n105["set sc_to"]
   b104 --> n105
   c103 -- "else" --> n105
   c106{"case"}
   n105 --> c106
   b107["set assignment_side_effect"]
   c106 -- "sc_medium === 'email' && !sc_to" --> b107
   n108["set sc_email_q, sc_email_q_es"]
   b107 --> n108
   c106 -- "else" --> n108
   c109{"case"}
   n108 --> c109
   b110[["call ask-email"]]
   class b110 flowstep
   c109 -- "sc_medium === 'email' && !sc_to" --> b110
   c111{"case"}
   b110 --> c111
   c109 -- "else" --> c111
   b112["set sc_read_back"]
   c111 -- "sc_medium === 'email' && !sc_to" --> b112
   c113{"case"}
   b112 --> c113
   c111 -- "else" --> c113
   b114["set sc_to"]
   c113 -- "sc_medium === 'email' && !sc_to" --> b114
   c115{"case"}
   b114 --> c115
   c113 -- "else" --> c115
   b116["say: Sorry, I couldn't read that email address, so I didn't send…"]
   c115 -- "sc_medium === 'email' && !sc_to" --> b116
   c117{"case"}
   b116 --> c117
   c115 -- "else" --> c117
   b118(["end (back to caller)"])
   class b118 endstep
   c117 -- "sc_medium === 'email' && !sc_to" --> b118
   n119["set sc_warning, sc_warning_es, sc_ask"]
   c117 -- "else" --> n119
   c120{"case"}
   n119 --> c120
   b121["set sc_target"]
   c120 -- "sc_ask" --> b121
   c122{"case"}
   b121 --> c122
   c120 -- "else" --> c122
   b123["set sc_confirm_q"]
   c122 -- "sc_ask" --> b123
   c124{"case"}
   b123 --> c124
   c122 -- "else" --> c124
   b125["set sc_confirm_q_es"]
   c124 -- "sc_ask" --> b125
   c126{"case"}
   b125 --> c126
   c124 -- "else" --> c126
   b127[["call ask-choice sc_confirm_q"]]
   class b127 flowstep
   c126 -- "sc_ask" --> b127
   c128{"case"}
   b127 --> c128
   c126 -- "else" --> c128
   b129["set sc_given"]
   c128 -- "sc_ask && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b129
   c130{"case"}
   b129 --> c130
   c128 -- "else" --> c130
   b131["set sc_medium"]
   c130 -- "sc_ask && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b131
   c132{"case"}
   b131 --> c132
   c130 -- "else" --> c132
   b133(["replace → send-copy"])
   class b133 endstep
   c132 -- "sc_ask && !!sc_given && (sc_medium === 'email' #124;#124; sc_medium === 'text…" --> b133
   c134{"case"}
   c132 -- "else" --> c134
   b135["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c134 -- "sc_ask && cargo.choice !== 'yes'" --> b135
   c136{"case"}
   b135 --> c136
   c134 -- "else" --> c136
   b137(["end (back to caller)"])
   class b137 endstep
   c136 -- "sc_ask && cargo.choice !== 'yes'" --> b137
   n138["set sc_subject"]
   c136 -- "else" --> n138
   c139{"case"}
   n138 --> c139
   b140[["call send-text"]]
   class b140 flowstep
   c139 -- "sc_medium === 'text'" --> b140
   c141{"case"}
   b140 --> c141
   c139 -- "else" --> c141
   b142[["call send-email-message"]]
   class b142 flowstep
   c141 -- "sc_medium === 'email'" --> b142
   n143["set sc_sent, sc_what, sc_what_es"]
   b142 --> n143
   c141 -- "else" --> n143
   c144{"case"}
   n143 --> c144
   b145["say: Done. I texted #123;#123;sc_what#125;#125; to the number ending in #123;#123;cargo.…"]
   c144 -- "sc_sent && sc_medium === 'text'" --> b145
   c146{"case"}
   b145 --> c146
   c144 -- "else" --> c146
   b147["say: Done. I emailed #123;#123;sc_what#125;#125; to #123;#123;sc_to#125;#125;.#123;#123;typeof no_closin…"]
   c146 -- "sc_sent && sc_medium === 'email'" --> b147
   c148{"case"}
   b147 --> c148
   c146 -- "else" --> c148
   b149["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c148 -- "!sc_sent" --> b149
   c150{"case"}
   b149 --> c150
   c148 -- "else" --> c150
   b151(["end (back to caller)"])
   class b151 endstep
   c150 -- "!sc_sent" --> b151
   DONE(["end (back to caller)"])
   class DONE endstep
   c150 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
