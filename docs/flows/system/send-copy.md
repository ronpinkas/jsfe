# SendCopy

<!-- generated:start -->
**SendCopy** · `send-copy` · version 1.5.0 · **entry point** (intent detection can start it) · steps · isolated scope

> Asks to be sent something by text or email, whatever it is ('email me that', 'text me the case number', 'send me the receipt', 'can I have that emailed to me', 'send me a copy of this chat', 'mándame eso por mensaje', 'me lo puede mandar por correo'), or asks to continue this conversation on the web or another device ('can I continue this on my computer?', 'send me a link to continue on the web', '¿puedo seguir esto en mi computadora?'). Not: continuing the conversation by text (SwitchToText).

- **Parameters:** 
  - `item`: What the user asks to have sent: the reply or document they name or point to. 'That', 'it', 'this', 'eso' or 'lo que me dijo' is the latest reply; the whole chat, conversation or transcript ('toda la conversación') is the whole conversation; continuing on the web, a computer or another device is the link to continue on the web. When they ask for a receipt, statement, contract or other document, only a document value fits, never a reply that talks about it; with no such document, no value.
  - `medium` (text / email): How the user asks to have it sent: text for a text message or SMS ('mensaje', 'texto'), email for an email ('correo').
  - `destination`: The phone number or email address the user gave to send it to, as given.
  - `unavailable`: true when the user asks for a document (a receipt, contract, statement, invoice or form), also when they only name it ('receipt of purchase', 'mi contrato'), and no value of item is that document; a reply that only mentions it is not it. false for anything else: what was said ('that', 'it'), information such as a balance, an address or a case, or a document that is one of item's values.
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
   c6 -- "(!sc_item #124;#124; sc_item.kind === 'reply') && typeof unavailable !== 'und…" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9(["end (back to caller)"])
   class b9 endstep
   c8 -- "(!sc_item #124;#124; sc_item.kind === 'reply') && typeof unavailable !== 'und…" --> b9
   c10{"case"}
   c8 -- "else" --> c10
   b11["set sc_offered"]
   c10 -- "(!sc_item #124;#124; sc_item.kind === 'reply') && typeof unavailable !== 'und…" --> b11
   c12{"case"}
   b11 --> c12
   c10 -- "else" --> c12
   b13["say: I can't send that from here.#123;#123;sc_offered ? ' I can send you…"]
   c12 -- "(!sc_item #124;#124; sc_item.kind === 'reply') && typeof unavailable !== 'und…" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15(["end (back to caller)"])
   class b15 endstep
   c14 -- "(!sc_item #124;#124; sc_item.kind === 'reply') && typeof unavailable !== 'und…" --> b15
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
   b25["set assignment_side_effect"]
   c24 -- "!sc_item" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   b27[["call ask-choice sc_offer_q"]]
   class b27 flowstep
   c26 -- "!sc_item" --> b27
   c28{"case"}
   b27 --> c28
   c26 -- "else" --> c28
   b29["set sc_item"]
   c28 -- "!sc_item" --> b29
   c30{"case"}
   b29 --> c30
   c28 -- "else" --> c30
   b31["set medium"]
   c30 -- "!!sc_item && cargo.choice === 'yes' && !!cargo.rankedArguments && typ…" --> b31
   n32["set assignment_side_effect"]
   b31 --> n32
   c30 -- "else" --> n32
   c33{"case"}
   n32 --> c33
   b34["say: Okay. Tell me what you'd like me to send, for example: text…"]
   c33 -- "!sc_item" --> b34
   c35{"case"}
   b34 --> c35
   c33 -- "else" --> c35
   b36(["end (back to caller)"])
   class b36 endstep
   c35 -- "!sc_item" --> b36
   n37["set sc_email, sc_phone, sc_medium, sc_on_file, sc_account_email"]
   c35 -- "else" --> n37
   c38{"case"}
   n37 --> c38
   b39["set sc_medium"]
   c38 -- "sc_item.kind === 'web_link' && !sc_medium && !!cargo.twilioNumber && …" --> b39
   c40{"case"}
   b39 --> c40
   c38 -- "else" --> c40
   b41["set sc_email"]
   c40 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_on_file" --> b41
   c42{"case"}
   b41 --> c42
   c40 -- "else" --> c42
   b43["set sc_medium"]
   c42 -- "sc_item.kind === 'web_link' && !sc_medium && !!sc_email" --> b43
   c44{"case"}
   b43 --> c44
   c42 -- "else" --> c44
   b45[/"tool: get-web-chat-link"/]
   class b45 toolstep
   c44 -- "sc_item.kind === 'web_link'" --> b45
   b45f["set sc_link"]
   b45 -- "fails" --> b45f
   c46{"case"}
   b45 --> c46
   b45f --> c46
   c44 -- "else" --> c46
   b47["say: Sorry, I couldn't make a link to continue on the web.#123;#123;type…"]
   c46 -- "sc_item.kind === 'web_link' && !sc_link" --> b47
   c48{"case"}
   b47 --> c48
   c46 -- "else" --> c48
   b49(["end (back to caller)"])
   class b49 endstep
   c48 -- "sc_item.kind === 'web_link' && !sc_link" --> b49
   n50["set sc_content, sc_too_long, sc_media, sc_forced"]
   c48 -- "else" --> n50
   c51{"case"}
   n50 --> c51
   b52["say: That's too long for a text message, so I'll email it."]
   c51 -- "sc_forced === 'email' && sc_too_long" --> b52
   c53{"case"}
   b52 --> c53
   c51 -- "else" --> c53
   b54["say: I can only send that by email, so I'll email it."]
   c53 -- "sc_forced === 'email' && !sc_too_long" --> b54
   c55{"case"}
   b54 --> c55
   c53 -- "else" --> c55
   b56["say: I can only send that by text, so I'll text it."]
   c55 -- "sc_forced === 'text'" --> b56
   n57["set sc_medium, sc_medium_q, sc_medium_q_es"]
   b56 --> n57
   c55 -- "else" --> n57
   c58{"case"}
   n57 --> c58
   b59[["call ask-choice sc_medium_q"]]
   class b59 flowstep
   c58 -- "!sc_medium" --> b59
   c60{"case"}
   b59 --> c60
   c58 -- "else" --> c60
   b61["set sc_medium"]
   c60 -- "!sc_medium" --> b61
   c62{"case"}
   b61 --> c62
   c60 -- "else" --> c62
   b63["set sc_email"]
   c62 -- "sc_medium === 'email' && !sc_email" --> b63
   c64{"case"}
   b63 --> c64
   c62 -- "else" --> c64
   b65["set sc_phone"]
   c64 -- "sc_medium === 'text' && !sc_phone" --> b65
   c66{"case"}
   b65 --> c66
   c64 -- "else" --> c66
   b67["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c66 -- "!sc_medium" --> b67
   c68{"case"}
   b67 --> c68
   c66 -- "else" --> c68
   b69(["end (back to caller)"])
   class b69 endstep
   c68 -- "!sc_medium" --> b69
   n70["set sc_other"]
   c68 -- "else" --> n70
   c71{"case"}
   n70 --> c71
   b72[["call ask-choice What phone number should I text it to?"]]
   class b72 flowstep
   c71 -- "sc_other && sc_medium === 'text'" --> b72
   c73{"case"}
   b72 --> c73
   c71 -- "else" --> c73
   b74["set sc_phone"]
   c73 -- "sc_other && sc_medium === 'text'" --> b74
   c75{"case"}
   b74 --> c75
   c73 -- "else" --> c75
   b76["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c75 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b76
   c77{"case"}
   b76 --> c77
   c75 -- "else" --> c77
   b78(["end (back to caller)"])
   class b78 endstep
   c77 -- "sc_other && sc_medium === 'text' && !sc_phone" --> b78
   c79{"case"}
   c77 -- "else" --> c79
   b80["set assignment_side_effect"]
   c79 -- "sc_other && sc_medium === 'email'" --> b80
   c81{"case"}
   b80 --> c81
   c79 -- "else" --> c81
   b82[["call ask-email"]]
   class b82 flowstep
   c81 -- "sc_other && sc_medium === 'email'" --> b82
   c83{"case"}
   b82 --> c83
   c81 -- "else" --> c83
   b84["set sc_email"]
   c83 -- "sc_other && sc_medium === 'email'" --> b84
   c85{"case"}
   b84 --> c85
   c83 -- "else" --> c85
   b86["set sc_read_back"]
   c85 -- "sc_other && sc_medium === 'email'" --> b86
   c87{"case"}
   b86 --> c87
   c85 -- "else" --> c87
   b88["say: Sorry, I couldn't read that email address, so I didn't send…"]
   c87 -- "sc_other && sc_medium === 'email' && !sc_email" --> b88
   c89{"case"}
   b88 --> c89
   c87 -- "else" --> c89
   b90(["end (back to caller)"])
   class b90 endstep
   c89 -- "sc_other && sc_medium === 'email' && !sc_email" --> b90
   n91["set sc_given"]
   c89 -- "else" --> n91
   c92{"case"}
   n91 --> c92
   b93["set assignment_side_effect"]
   c92 -- "!!sc_item.sender" --> b93
   c94{"case"}
   b93 --> c94
   c92 -- "else" --> c94
   b95[["call #123;#123;sc_item.sender#125;#125;"]]
   class b95 flowstep
   c94 -- "!!sc_item.sender" --> b95
   c96{"case"}
   b95 --> c96
   c94 -- "else" --> c96
   b97["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c96 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b97
   c98{"case"}
   b97 --> c98
   c96 -- "else" --> c98
   b99(["end (back to caller)"])
   class b99 endstep
   c98 -- "!!sc_item.sender && cargo.copyHandled !== true" --> b99
   c100{"case"}
   c98 -- "else" --> c100
   b101(["end (back to caller)"])
   class b101 endstep
   c100 -- "!!sc_item.sender" --> b101
   c102{"case"}
   c100 -- "else" --> c102
   b103["set assignment_side_effect"]
   c102 -- "sc_medium === 'text'" --> b103
   c104{"case"}
   b103 --> c104
   c102 -- "else" --> c104
   b105[["call ask-choice What phone number should I text it to?"]]
   class b105 flowstep
   c104 -- "sc_medium === 'text' && !cargo.textTo" --> b105
   c106{"case"}
   b105 --> c106
   c104 -- "else" --> c106
   b107["set assignment_side_effect"]
   c106 -- "sc_medium === 'text' && !cargo.textTo" --> b107
   c108{"case"}
   b107 --> c108
   c106 -- "else" --> c108
   b109["say: Sorry, I couldn't read that phone number.#123;#123;typeof no_closin…"]
   c108 -- "sc_medium === 'text' && !cargo.textTo" --> b109
   c110{"case"}
   b109 --> c110
   c108 -- "else" --> c110
   b111(["end (back to caller)"])
   class b111 endstep
   c110 -- "sc_medium === 'text' && !cargo.textTo" --> b111
   c112{"case"}
   c110 -- "else" --> c112
   b113["set assignment_side_effect"]
   c112 -- "sc_medium === 'text'" --> b113
   n114["set sc_to"]
   b113 --> n114
   c112 -- "else" --> n114
   c115{"case"}
   n114 --> c115
   b116["set assignment_side_effect"]
   c115 -- "sc_medium === 'email' && !sc_to" --> b116
   n117["set sc_email_q, sc_email_q_es"]
   b116 --> n117
   c115 -- "else" --> n117
   c118{"case"}
   n117 --> c118
   b119[["call ask-email"]]
   class b119 flowstep
   c118 -- "sc_medium === 'email' && !sc_to" --> b119
   c120{"case"}
   b119 --> c120
   c118 -- "else" --> c120
   b121["set sc_read_back"]
   c120 -- "sc_medium === 'email' && !sc_to" --> b121
   c122{"case"}
   b121 --> c122
   c120 -- "else" --> c122
   b123["set sc_to"]
   c122 -- "sc_medium === 'email' && !sc_to" --> b123
   c124{"case"}
   b123 --> c124
   c122 -- "else" --> c124
   b125["say: Sorry, I couldn't read that email address, so I didn't send…"]
   c124 -- "sc_medium === 'email' && !sc_to" --> b125
   c126{"case"}
   b125 --> c126
   c124 -- "else" --> c126
   b127(["end (back to caller)"])
   class b127 endstep
   c126 -- "sc_medium === 'email' && !sc_to" --> b127
   n128["set sc_warning, sc_warning_es, sc_ask"]
   c126 -- "else" --> n128
   c129{"case"}
   n128 --> c129
   b130["set sc_target"]
   c129 -- "sc_ask" --> b130
   c131{"case"}
   b130 --> c131
   c129 -- "else" --> c131
   b132["set sc_confirm_q"]
   c131 -- "sc_ask" --> b132
   c133{"case"}
   b132 --> c133
   c131 -- "else" --> c133
   b134["set sc_confirm_q_es"]
   c133 -- "sc_ask" --> b134
   c135{"case"}
   b134 --> c135
   c133 -- "else" --> c135
   b136[["call ask-choice sc_confirm_q"]]
   class b136 flowstep
   c135 -- "sc_ask" --> b136
   c137{"case"}
   b136 --> c137
   c135 -- "else" --> c137
   b138["set sc_given"]
   c137 -- "sc_ask && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b138
   c139{"case"}
   b138 --> c139
   c137 -- "else" --> c139
   b140["set sc_medium"]
   c139 -- "sc_ask && (cargo.choice === 'email' #124;#124; cargo.choice === 'text')" --> b140
   c141{"case"}
   b140 --> c141
   c139 -- "else" --> c141
   b142(["replace → send-copy"])
   class b142 endstep
   c141 -- "sc_ask && !!sc_given && (sc_medium === 'email' #124;#124; sc_medium === 'text…" --> b142
   c143{"case"}
   c141 -- "else" --> c143
   b144["say: Okay, I didn't send it.#123;#123;typeof no_closing !== 'undefined' …"]
   c143 -- "sc_ask && cargo.choice !== 'yes'" --> b144
   c145{"case"}
   b144 --> c145
   c143 -- "else" --> c145
   b146(["end (back to caller)"])
   class b146 endstep
   c145 -- "sc_ask && cargo.choice !== 'yes'" --> b146
   n147["set sc_subject"]
   c145 -- "else" --> n147
   c148{"case"}
   n147 --> c148
   b149[["call send-text"]]
   class b149 flowstep
   c148 -- "sc_medium === 'text'" --> b149
   c150{"case"}
   b149 --> c150
   c148 -- "else" --> c150
   b151[["call send-email-message"]]
   class b151 flowstep
   c150 -- "sc_medium === 'email'" --> b151
   n152["set sc_sent, sc_what, sc_what_es"]
   b151 --> n152
   c150 -- "else" --> n152
   c153{"case"}
   n152 --> c153
   b154["say: Done. I texted #123;#123;sc_what#125;#125; to the number ending in #123;#123;cargo.…"]
   c153 -- "sc_sent && sc_medium === 'text'" --> b154
   c155{"case"}
   b154 --> c155
   c153 -- "else" --> c155
   b156["say: Done. I emailed #123;#123;sc_what#125;#125; to #123;#123;sc_to#125;#125;.#123;#123;typeof no_closin…"]
   c155 -- "sc_sent && sc_medium === 'email'" --> b156
   c157{"case"}
   b156 --> c157
   c155 -- "else" --> c157
   b158["say: Sorry, I couldn't send it.#123;#123;typeof no_closing !== 'undefine…"]
   c157 -- "!sc_sent" --> b158
   c159{"case"}
   b158 --> c159
   c157 -- "else" --> c159
   b160(["end (back to caller)"])
   class b160 endstep
   c159 -- "!sc_sent" --> b160
   DONE(["end (back to caller)"])
   class DONE endstep
   c159 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
