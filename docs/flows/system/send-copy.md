# SendCopy

<!-- generated:start -->
**SendCopy** · `send-copy` · version 1.5.0 · **entry point** (intent detection can start it) · steps · isolated scope

> Asks to be sent something by text or email, whatever it is ('email me that', 'text me the case number', 'send me the receipt', 'can I have that emailed to me', 'send me a copy of this chat', 'mándame eso por mensaje', 'me lo puede mandar por correo'), or asks to continue this conversation on the web or another device ('can I continue this on my computer?', 'send me a link to continue on the web', '¿puedo seguir esto en mi computadora?'). Not: continuing the conversation by text (SwitchToText).

- **Parameters:** 
  - `item`: What the user asks to have sent: the reply or document they name or point to. 'That', 'it', 'this', 'eso' or 'lo que me dijo' is the latest reply; the whole chat, conversation or transcript ('toda la conversación') is the whole conversation; continuing on the web, a computer or another device is the link to continue on the web. A named document that is none of these values is no value.
  - `medium` (text / email): How the user asks to have it sent: text for a text message or SMS ('mensaje', 'texto'), email for an email ('correo').
  - `destination`: The phone number or email address the user gave to send it to, as given.
  - `unavailable`: true when what the user asks for, also when they only name it ('receipt of purchase', 'mi contrato'), is none of item's values: a document this conversation did not produce. false when they point to something said ('that', 'it') or it is one of item's values.
  - `asked`: When unavailable is true: the document the user asks for, in their words ('the receipt of my purchase', 'mi contrato'); empty otherwise.
  - `no_closing`: Internal: true when the calling flow continues the conversation itself, so no closing question is asked.
  - `other_destination`: true when the user asks to send it to a different, new or other phone number or email than their own, without saying what it is ('another number', 'a different email', 'otro número', 'a mi otro correo'); false when they give the number or email, or name none.
- **Calls:** {{cargo.documentRequestFlow}} (call), [ask-choice](ask-choice.md) (call), [send-copy-destination-answer](send-copy-destination-answer.md) (answer_precheck of ask-choice, answer_precheck), [ask-email](ask-email.md) (call), {{sc_item.sender}} (call), [send-copy](send-copy.md) (replace), [send-text](send-text.md) (call), [send-email-message](send-email-message.md) (call)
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
   n5["set sc_key, sc_item, sc_last, sc_last_head, sc_doc_list, sc_asked, sc_req…"]
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7[["call #123;#123;cargo.documentRequestFlow#125;#125;"]]
   class b7 flowstep
   c6 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9(["end (back to caller)"])
   class b9 endstep
   c8 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b9
   c10{"case"}
   c8 -- "else" --> c10
   b11["set sc_offered"]
   c10 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b11
   c12{"case"}
   b11 --> c12
   c10 -- "else" --> c12
   b13["say: I can't send that from here.#123;#123;sc_offered ? ' I can send you…"]
   c12 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15(["end (back to caller)"])
   class b15 endstep
   c14 -- "!sc_item && typeof unavailable !== 'undefined' && (unavailable === tr…" --> b15
   c16{"case"}
   c14 -- "else" --> c16
   b17["say: I can send you: #123;#123;sc_doc_list#125;#125;. Tell me which one, and whe…"]
   c16 -- "!sc_item && !sc_last" --> b17
   c18{"case"}
   b17 --> c18
   c16 -- "else" --> c18
   b19(["end (back to caller)"])
   class b19 endstep
   c18 -- "!sc_item && !sc_last" --> b19
   c20{"case"}
   c18 -- "else" --> c20
   b21["set sc_offer_q"]
   c20 -- "!sc_item" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   b23["set sc_offer_q_es"]
   c22 -- "!sc_item" --> b23
   c24{"case"}
   b23 --> c24
   c22 -- "else" --> c24
   b25[["call ask-choice sc_offer_q"]]
   class b25 flowstep
   c24 -- "!sc_item" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27["set sc_item"]
   c26 -- "!sc_item" --> b27
   c28{"case"}
   b27 --> c28
   c26 -- "else" --> c28
   b29["say: Okay. Tell me what you'd like me to send, for example: text…"]
   c28 -- "!sc_item" --> b29
   c30{"case"}
   b29 --> c30
   c28 -- "else" --> c30
   b31(["end (back to caller)"])
   class b31 endstep
   c30 -- "!sc_item" --> b31
   n32["set sc_email, sc_phone, sc_medium, sc_on_file, sc_account_email"]
   c30 -- "else" --> n32
   c33{"case"}
   n32 --> c33
   b34["set sc_medium"]
   c33 -- "sc_item.kind === 'web_link' && !sc_medium && !!cargo.twilioNumber && …" --> b34
   c35{"case"}
   b34 --> c35
   c33 -- "else" --> c35
   b36["set sc_email"]
   c35 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_on_file" --> b36
   c37{"case"}
   b36 --> c37
   c35 -- "else" --> c37
   b38["set sc_medium"]
   c37 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_email" --> b38
   c39{"case"}
   b38 --> c39
   c37 -- "else" --> c39
   b40[/"tool: get-web-chat-link"/]
   class b40 toolstep
   c39 -- "sc_item.kind === 'web_link'" --> b40
   b40f["set sc_link"]
   b40 -- "fails" --> b40f
   c41{"case"}
   b40 --> c41
   b40f --> c41
   c39 -- "else" --> c41
   b42["say: Sorry, I couldn't make a link to continue on the web.#123;#123;type…"]
   c41 -- "sc_item.kind === 'web_link' && !sc_link" --> b42
   c43{"case"}
   b42 --> c43
   c41 -- "else" --> c43
   b44(["end (back to caller)"])
   class b44 endstep
   c43 -- "sc_item.kind === 'web_link' && !sc_link" --> b44
   n45["set sc_content, sc_too_long, sc_media, sc_forced"]
   c43 -- "else" --> n45
   c46{"case"}
   n45 --> c46
   b47["say: That's too long for a text message, so I'll email it."]
   c46 -- "sc_forced === 'email' && sc_too_long" --> b47
   c48{"case"}
   b47 --> c48
   c46 -- "else" --> c48
   b49["say: I can only send that by email, so I'll email it."]
   c48 -- "sc_forced === 'email' && !sc_too_long" --> b49
   c50{"case"}
   b49 --> c50
   c48 -- "else" --> c50
   b51["say: I can only send that by text, so I'll text it."]
   c50 -- "sc_forced === 'text'" --> b51
   n52["set sc_medium, sc_medium_q, sc_medium_q_es"]
   b51 --> n52
   c50 -- "else" --> n52
   c53{"case"}
   n52 --> c53
   b54[["call ask-choice sc_medium_q"]]
   class b54 flowstep
   c53 -- "!sc_medium" --> b54
   c55{"case"}
   b54 --> c55
   c53 -- "else" --> c55
   b56["set sc_medium"]
   c55 -- "!sc_medium" --> b56
   c57{"case"}
   b56 --> c57
   c55 -- "else" --> c57
   b58["set sc_email"]
   c57 -- "sc_medium === 'email' && !sc_email" --> b58
   c59{"case"}
   b58 --> c59
   c57 -- "else" --> c59
   b60["set sc_phone"]
   c59 -- "sc_medium === 'text' && !sc_phone" --> b60
   c61{"case"}
   b60 --> c61
   c59 -- "else" --> c61
   b62["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c61 -- "!sc_medium" --> b62
   c63{"case"}
   b62 --> c63
   c61 -- "else" --> c63
   b64(["end (back to caller)"])
   class b64 endstep
   c63 -- "!sc_medium" --> b64
   n65["set sc_other"]
   c63 -- "else" --> n65
   c66{"case"}
   n65 --> c66
   b67[["call ask-choice What phone number should I text it to?"]]
   class b67 flowstep
   c66 -- "sc_other && sc_medium === 'text'" --> b67
   c68{"case"}
   b67 --> c68
   c66 -- "else" --> c68
   b69["set sc_phone"]
   c68 -- "sc_other && sc_medium === 'text'" --> b69
   c70{"case"}
   b69 --> c70
   c68 -- "else" --> c70
   b71["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c70 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b71
   c72{"case"}
   b71 --> c72
   c70 -- "else" --> c72
   b73(["end (back to caller)"])
   class b73 endstep
   c72 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b73
   c74{"case"}
   c72 -- "else" --> c74
   b75["set assignment_side_effect"]
   c74 -- "sc_other && sc_medium === 'email'" --> b75
   c76{"case"}
   b75 --> c76
   c74 -- "else" --> c76
   b77[["call ask-email"]]
   class b77 flowstep
   c76 -- "sc_other && sc_medium === 'email'" --> b77
   c78{"case"}
   b77 --> c78
   c76 -- "else" --> c78
   b79["set sc_email"]
   c78 -- "sc_other && sc_medium === 'email'" --> b79
   c80{"case"}
   b79 --> c80
   c78 -- "else" --> c80
   b81["set sc_read_back"]
   c80 -- "sc_other && sc_medium === 'email'" --> b81
   c82{"case"}
   b81 --> c82
   c80 -- "else" --> c82
   b83["say: Sorry, I couldn't read that email address, so I didn't send…"]
   c82 -- "sc_other && sc_medium === 'email' && !sc_email" --> b83
   c84{"case"}
   b83 --> c84
   c82 -- "else" --> c84
   b85(["end (back to caller)"])
   class b85 endstep
   c84 -- "sc_other && sc_medium === 'email' && !sc_email" --> b85
   n86["set sc_given"]
   c84 -- "else" --> n86
   c87{"case"}
   n86 --> c87
   b88["set assignment_side_effect"]
   c87 -- "!!sc_item.sender" --> b88
   c89{"case"}
   b88 --> c89
   c87 -- "else" --> c89
   b90[["call #123;#123;sc_item.sender#125;#125;"]]
   class b90 flowstep
   c89 -- "!!sc_item.sender" --> b90
   c91{"case"}
   b90 --> c91
   c89 -- "else" --> c91
   b92["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c91 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b92
   c93{"case"}
   b92 --> c93
   c91 -- "else" --> c93
   b94(["end (back to caller)"])
   class b94 endstep
   c93 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b94
   c95{"case"}
   c93 -- "else" --> c95
   b96(["end (back to caller)"])
   class b96 endstep
   c95 -- "!!sc_item.sender" --> b96
   c97{"case"}
   c95 -- "else" --> c97
   b98["set assignment_side_effect"]
   c97 -- "sc_medium === 'text'" --> b98
   c99{"case"}
   b98 --> c99
   c97 -- "else" --> c99
   b100[["call ask-choice What phone number should I text it to?"]]
   class b100 flowstep
   c99 -- "sc_medium === 'text' && !cargo.textTo" --> b100
   c101{"case"}
   b100 --> c101
   c99 -- "else" --> c101
   b102["set assignment_side_effect"]
   c101 -- "sc_medium === 'text' && !cargo.textTo" --> b102
   c103{"case"}
   b102 --> c103
   c101 -- "else" --> c103
   b104["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c103 -- "sc_medium === 'text' && !cargo.textTo" --> b104
   c105{"case"}
   b104 --> c105
   c103 -- "else" --> c105
   b106(["end (back to caller)"])
   class b106 endstep
   c105 -- "sc_medium === 'text' && !cargo.textTo" --> b106
   c107{"case"}
   c105 -- "else" --> c107
   b108["set assignment_side_effect"]
   c107 -- "sc_medium === 'text'" --> b108
   n109["set sc_to"]
   b108 --> n109
   c107 -- "else" --> n109
   c110{"case"}
   n109 --> c110
   b111["set assignment_side_effect"]
   c110 -- "sc_medium === 'email' && !sc_to" --> b111
   n112["set sc_email_q, sc_email_q_es"]
   b111 --> n112
   c110 -- "else" --> n112
   c113{"case"}
   n112 --> c113
   b114[["call ask-email"]]
   class b114 flowstep
   c113 -- "sc_medium === 'email' && !sc_to" --> b114
   c115{"case"}
   b114 --> c115
   c113 -- "else" --> c115
   b116["set sc_read_back"]
   c115 -- "sc_medium === 'email' && !sc_to" --> b116
   c117{"case"}
   b116 --> c117
   c115 -- "else" --> c117
   b118["set sc_to"]
   c117 -- "sc_medium === 'email' && !sc_to" --> b118
   c119{"case"}
   b118 --> c119
   c117 -- "else" --> c119
   b120["say: Sorry, I couldn't read that email address, so I didn't send…"]
   c119 -- "sc_medium === 'email' && !sc_to" --> b120
   c121{"case"}
   b120 --> c121
   c119 -- "else" --> c121
   b122(["end (back to caller)"])
   class b122 endstep
   c121 -- "sc_medium === 'email' && !sc_to" --> b122
   n123["set sc_warning, sc_warning_es, sc_ask"]
   c121 -- "else" --> n123
   c124{"case"}
   n123 --> c124
   b125["set sc_target"]
   c124 -- "sc_ask" --> b125
   c126{"case"}
   b125 --> c126
   c124 -- "else" --> c126
   b127["set sc_confirm_q"]
   c126 -- "sc_ask" --> b127
   c128{"case"}
   b127 --> c128
   c126 -- "else" --> c128
   b129["set sc_confirm_q_es"]
   c128 -- "sc_ask" --> b129
   c130{"case"}
   b129 --> c130
   c128 -- "else" --> c130
   b131[["call ask-choice sc_confirm_q"]]
   class b131 flowstep
   c130 -- "sc_ask" --> b131
   c132{"case"}
   b131 --> c132
   c130 -- "else" --> c132
   b133["set sc_given"]
   c132 -- "sc_ask && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b133
   c134{"case"}
   b133 --> c134
   c132 -- "else" --> c134
   b135["set sc_medium"]
   c134 -- "sc_ask && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b135
   c136{"case"}
   b135 --> c136
   c134 -- "else" --> c136
   b137(["replace → send-copy"])
   class b137 endstep
   c136 -- "sc_ask && !!sc_given && (sc_medium === 'email' #124;#124; sc_medium === 'text…" --> b137
   c138{"case"}
   c136 -- "else" --> c138
   b139["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c138 -- "sc_ask && cargo.choice !== 'yes'" --> b139
   c140{"case"}
   b139 --> c140
   c138 -- "else" --> c140
   b141(["end (back to caller)"])
   class b141 endstep
   c140 -- "sc_ask && cargo.choice !== 'yes'" --> b141
   n142["set sc_subject"]
   c140 -- "else" --> n142
   c143{"case"}
   n142 --> c143
   b144[["call send-text"]]
   class b144 flowstep
   c143 -- "sc_medium === 'text'" --> b144
   c145{"case"}
   b144 --> c145
   c143 -- "else" --> c145
   b146[["call send-email-message"]]
   class b146 flowstep
   c145 -- "sc_medium === 'email'" --> b146
   n147["set sc_sent, sc_what, sc_what_es"]
   b146 --> n147
   c145 -- "else" --> n147
   c148{"case"}
   n147 --> c148
   b149["say: Done. I texted #123;#123;sc_what#125;#125; to the number ending in #123;#123;cargo.…"]
   c148 -- "sc_sent && sc_medium === 'text'" --> b149
   c150{"case"}
   b149 --> c150
   c148 -- "else" --> c150
   b151["say: Done. I emailed #123;#123;sc_what#125;#125; to #123;#123;sc_to#125;#125;.#123;#123;typeof no_closin…"]
   c150 -- "sc_sent && sc_medium === 'email'" --> b151
   c152{"case"}
   b151 --> c152
   c150 -- "else" --> c152
   b153["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c152 -- "!sc_sent" --> b153
   c154{"case"}
   b153 --> c154
   c152 -- "else" --> c154
   b155(["end (back to caller)"])
   class b155 endstep
   c154 -- "!sc_sent" --> b155
   DONE(["end (back to caller)"])
   class DONE endstep
   c154 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
