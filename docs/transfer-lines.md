# Transfer departments: the host contract

The system worker `transfer-to-line` offers a warm transfer to one of the tenant's departments, named by a **key**
(`store_delivery`). The flow never holds a number: the host dials only the number the tenant configured for that key,
so no flow can send a call anywhere else.

## What the host stamps on every turn

Before the engine runs, the host sets `cargo.transferLines` from the tenant's configuration, and removes any
`cargo.transferTo` left on the session:

```
cargo.transferLines = {
  store_delivery: {
    name: 'our store delivery team',            // said in a sentence ("connect you with our store delivery team")
    name_es: 'nuestro equipo de entregas',
    phone: '1-800-555-0142',                    // as written; the worker says it with phoneToSpeech; never dialed from here
    hours: 'every day from 9 AM to 5 PM, Pacific time',  // '' when the department has no schedule
    hours_es: 'todos los días de 9:00 a 17:00, hora del Pacífico',
    available: true                             // true ONLY on a call, inside the department's hours
  }
}
```

A key the tenant did not configure is absent. Keys are `^[a-z][a-z0-9_]{1,31}$`.

## What the worker does

Parameters: `line` (the key, required), `lead` / `lead_es` (a sentence before the offer), `confirmed` (the caller
already asked to be connected: no question). `no_closing` is internal: the calling flow goes on, so "anything else" is not asked.

| state | the caller hears | cargo |
|---|---|---|
| key absent | "Sorry, I can't connect you with that team from here." + anything else (outcome `unresolved`, reason `no_transfer_line`) | none |
| `available` false, on a call | "{Name} can help, but I am not able to connect you at this time. Their working hours are {hours}, and their direct phone number is {phone}." + anything else | none |
| `available` false, not a call | "You can reach {name} at {phone}, {hours}." + anything else | none |
| available, `confirmed` | "Connecting you with {name}." | `transferTo = key` |
| available, asked, YES (1) | "Connecting you with {name}." | `transferTo = key` |
| available, asked, NO (2) | "Okay. You can reach {name} at …" + anything else | none |

The number is said only when no transfer happens, and on a call in words (`phoneToSpeech`: "one, eight hundred, five five
five, zero one four two"). On a transfer the worker RETURNs (`keepSay`, outcome `resolved`, reason `transferred`): every flow ends and the
connecting line is the turn's reply.

## What the host must do after the engine

1. Read `cargo.transferTo` and **delete it**, so a transfer never outlives its turn.
2. Transfer only when the turn is a call, the key is still configured, and the department is open **now**
   (check again: the stamp was taken before the engine ran).
3. Speak the connecting line, then dial the configured number. When the dial is not answered, give the caller the
   department's number.
4. Never take a number from the flow, the cargo or the caller's words.

The wording avoids the live-agent phrases a relay may match on ("transfer you now", "a live agent"), so a host that
detects a live-agent request from the reply text does not mistake a department transfer for one.
