# Shopify flows

<!-- generated:start -->
55 flows (3 entry points), 10 tools. The graph shows each entry point and the flows it reaches directly; a dotted arrow is a flow named rather than called (a hook, a prepare or present step, a default target). Each flow page charts its declarations: a provider (gate, source, facts, menu), a form (inputs in order, then its after steps), a performer (prepare, present, action) and any step list.

```mermaid
flowchart LR
   shopify_ql_product_search(["ShopifyQLProductSearch · shopify-ql-product-search"])
   shopify_ql_product_search --> shopify_ql_product_facts_load["shopify-ql-product-facts-load"]
   shopify_ql_product_search --> shopify_ql_product_stores["shopify-ql-product-stores"]
   shopify_ql_product_search --> shopify_ql_shown_product_read["shopify-ql-shown-product-read"]
   shopify_ql_product_search --> shopify_ql_products_fetch["shopify-ql-products-fetch"]
   shopify_ql_product_search --> x_text_destination[("text-destination (system)")]
   shopify_ql_product_search --> x_provide_data[("provide-data (system)")]
   shopify_ql_product_search --> shopify_ql_product_dialog["shopify-ql-product-dialog"]
   shopify_ql_track_order(["ShopifyQLTrackOrder · shopify-ql-track-order"])
   shopify_ql_track_order --> shopify_ql_order_gate["shopify-ql-order-gate"]
   shopify_ql_track_order --> shopify_ql_order_facts_load["shopify-ql-order-facts-load"]
   shopify_ql_track_order --> x_authenticate_user[("authenticate-user (system)")]
   shopify_ql_track_order -.-> shopify_ql_track_order["shopify-ql-track-order"]
   shopify_ql_track_order -.-> x_contact_support[("contact-support (system)")]
   shopify_ql_track_order --> x__cargo_shopifyOptions_verified_flow_[("#123;#123;cargo.shopifyOptions.verified_flow#125;#125; (not in this checkout)")]
   shopify_ql_track_order --> shopify_ql_shipstation_track_by_number_verified["shopify-ql-shipstation-track-by-number-verified"]
   shopify_ql_track_order --> shopify_ql_order_desk["shopify-ql-order-desk"]
   shopify_ql_store_policies(["ShopifyQLStorePolicies · shopify-ql-store-policies"])
   shopify_ql_store_policies --> shopify_ql_policies_load["shopify-ql-policies-load"]
   shopify_ql_store_policies --> x_no_action_needed[("no-action-needed (system)")]
   shopify_ql_store_policies --> shopify_ql_policy_question["shopify-ql-policy-question"]
   shopify_ql_store_policies --> x_provide_data[("provide-data (system)")]
```

## Entry points

| flow | kind | what it is |
|---|---|---|
| [shopify-ql-product-search](shopify-ql-product-search.md) | steps | Wants to find, price or check availability of a product, including one named alone or asked for by its brand, model or title ('tires', 'Nin… |
| [shopify-ql-track-order](shopify-ql-track-order.md) | steps | Asks about an order or package they placed: status, arrival, pickup readiness, tracking, contents, not arrived, or a list of their orders (… |
| [shopify-ql-store-policies](shopify-ql-store-policies.md) | steps | Asks a general store policy or FAQ rule: returns, refunds, exchanges, shipping or delivery ('do you ship to Canada', '¿cuál es su política … |

## Workers

| flow | kind | what it is |
|---|---|---|
| [shopify-ql-get-search-query](shopify-ql-get-search-query.md) | form + steps | Collect the product query exactly as spoken, using the shared contextual collector. |
| [shopify-ql-products-fetch](shopify-ql-products-fetch.md) | steps | Retrieve a new public catalog result and replace the prior context only with a valid response. |
| [shopify-ql-product-facts-load](shopify-ql-product-facts-load.md) | steps | Project only supported facts from the result list actually shown; keep ordinal positions stable. |
| [shopify-ql-product-dialog](shopify-ql-product-dialog.md) | form + steps | Collect the next question about shown products; unknown requests yield through the shared FORM contract. |
| [shopify-ql-product-stores](shopify-ql-product-stores.md) | form + steps | Collect the listed product and nearby city/state/ZIP, then retrieve live store inventory for its variant. |
| [shopify-ql-product-variant](shopify-ql-product-variant.md) | form + steps | Choose one descriptively labeled source variant for physical-store inventory. Online stock never implies the intended variant. |
| [shopify-ql-shown-products](shopify-ql-shown-products.md) | steps | The products the channel showed, each with every attribute it carries (title, brand, option values, the price the list reads) and its label… |
| [shopify-ql-shown-product-read](shopify-ql-shown-product-read.md) | steps | The one shown-product reader: a position key at the start, an ordinal, or words of the answer that are all attributes of exactly one shown … |
| [shopify-ql-product-selection-answer](shopify-ql-product-selection-answer.md) | steps | ask-choice's answer_validator at the store product question: an answer the keys did not read is read by the shown-product reader, and a pro… |
| [shopify-ql-product-selection-fits](shopify-ql-product-selection-fits.md) | steps | route_keys handler at the store product question: the answer fits several shown products (key fits:<numbers>); says which, counts an attemp… |
| [shopify-ql-product-selection-prepare](shopify-ql-product-selection-prepare.md) | steps | Offer only the product positions the channel actually showed, each labelled with every attribute the product carries (shopify-ql-shown-prod… |
| [shopify-ql-product-dialog-prepare](shopify-ql-product-dialog-prepare.md) | steps | Offer only supported store and text actions for this channel. |
| [shopify-ql-product-query-validate](shopify-ql-product-query-validate.md) | steps | Classify a product query before committing it. |
| [shopify-ql-product-dialog-validate](shopify-ql-product-dialog-validate.md) | steps | Distinguish a question about shown results from a new product request before accepting it. |
| [shopify-ql-product-city-validate](shopify-ql-product-city-validate.md) | steps | Classify a candidate place before accepting it or requesting inventory. |
| [shopify-ql-product-location-retry](shopify-ql-product-location-retry.md) | form + steps | Ask once for a corrected city or ZIP after a geocoding miss. |
| [shopify-ql-product-stores-present](shopify-ql-product-stores-present.md) | steps | Present live store inventory without fabricating locations, quantities or geocoding success. |
| [shopify-ql-product-links](shopify-ql-product-links.md) | form + steps | Send only the product links shown, to the explicitly resolved text destination, after a TEXT request. |
| [shopify-ql-product-links-prepare](shopify-ql-product-links-prepare.md) | steps | Prepare links for exactly the products the channel showed, without including unoffered results. |
| [shopify-ql-product-links-present](shopify-ql-product-links-present.md) | steps | Report link delivery only from the guarded send result. |
| [shopify-ql-tracking-unavailable](shopify-ql-tracking-unavailable.md) | steps | End an unavailable tracking exchange with the configured support contact; never invent a delivery date. |
| [shopify-ql-tracking-help](shopify-ql-tracking-help.md) | steps | Explain where a carrier number is found once per owned tracking form, then hand off without an indefinite re-ask. |
| [shopify-ql-order-gate](shopify-ql-order-gate.md) | steps | Verify the current Shopify contact and invalidate every private cached projection before a subject change. |
| [shopify-ql-orders-fetch](shopify-ql-orders-fetch.md) | steps | Load the verified customer orders through the shared subject-scoped source lifecycle. |
| [shopify-ql-orders-load](shopify-ql-orders-load.md) | steps | Retrieve orders for exactly the verified email or phone; a different proposed customer provides no orders. |
| [shopify-ql-order-detail](shopify-ql-order-detail.md) | steps | Load a focused order only under its verified contact; use shared source lifecycle and exact per-contact caches. |
| [shopify-ql-order-detail-load](shopify-ql-order-detail-load.md) | steps | Retrieve one verified order, distinguish a missing order from a failed service, and preserve carrier fallback. |
| [shopify-ql-order-shipments](shopify-ql-order-shipments.md) | steps | Retrieve each distinct package tracking number once under the already verified focused order; preserve per-package fallback. |
| [shopify-ql-order-carriers](shopify-ql-order-carriers.md) | steps | Load independent shipment status only for a tracking or delivery fact, not an item/details question. |
| [shopify-ql-order-desk](shopify-ql-order-desk.md) | steps | Select a verified order, answer one catalog-declared fact, and transfer each contextual follow-up into its owning FORM. A tenant with a lat… |
| [shopify-ql-no-orders](shopify-ql-no-orders.md) | steps | Nothing was found for the customer (no orders, or an order or tracking number that is not theirs): ask the shared question (ShopifyQLOrderN… |
| [shopify-ql-order-pickup](shopify-ql-order-pickup.md) | steps | Answer whether the selected order is a store pickup and where it stands: Shopify's pickup delivery method, or the tenant's own reading (car… |
| [shopify-ql-order-fulfillment](shopify-ql-order-fulfillment.md) | steps | Answer which store or location sends the selected order: Shopify's assigned and fulfilling locations, or the tenant's own reading of the or… |
| [shopify-ql-order-facts-load](shopify-ql-order-facts-load.md) | steps | Project localized focused-order facts from the verified Shopify detail and available carrier evidence. The `fulfillment` fact names the loc… |
| [shopify-ql-order-track](shopify-ql-order-track.md) | steps | Provide where the package is and its tracking for the verified focused order. |
| [shopify-ql-order-delivery](shopify-ql-order-delivery.md) | steps | Provide when the order arrives or was delivered for the verified focused order. |
| [shopify-ql-order-items](shopify-ql-order-items.md) | steps | Provide what is in the order for the verified focused order. |
| [shopify-ql-order-details](shopify-ql-order-details.md) | steps | Provide order state, total, items and shipping address for the verified focused order. |
| [shopify-ql-order-reply-check](shopify-ql-order-reply-check.md) | steps | Read a contextual order question or selection, using typed semantic continuation only when local field ownership cannot decide. A complaint… |
| [shopify-ql-order-question](shopify-ql-order-question.md) | form + steps | Collect one contextual order selection or follow-up using the standard reentrant FORM protocol. |
| [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md) | form + steps | No order the customer means was found: none for this contact, an order or tracking number that is not theirs, or one missing from the list … |
| [shopify-ql-tracking-inputs](shopify-ql-tracking-inputs.md) | form + steps | Collect a carrier tracking number through generic input matching; answer where to find it before resuming. |
| [shopify-ql-tracking-number-check](shopify-ql-tracking-number-check.md) | steps | Normalize a complete carrier identifier without joining arbitrary spoken words into a false number. |
| [shopify-ql-tracking-load](shopify-ql-tracking-load.md) | steps | Retrieve carrier status for an explicitly collected number; no inferred delivery state. |
| [shopify-ql-shipstation-track-by-number-verified](shopify-ql-shipstation-track-by-number-verified.md) | steps | Verify the contact, collect a carrier number and say its real status; a number that is not found gets the shared question (ShopifyQLNoOrder… |
| [shopify-ql-policy-question](shopify-ql-policy-question.md) | form + steps | Collect the policy question as spoken; the generic collector owns agent, exit, retry and resumable yield behavior. |
| [shopify-ql-policy-question-validate](shopify-ql-policy-question-validate.md) | steps | Classify a proposed policy question before accepting it; preserve the live collector when it remains a policy response. |
| [shopify-ql-policies-load](shopify-ql-policies-load.md) | steps | Retrieve policy matches for the current question; only nonempty textual FAQ answers can become provider evidence. |
| [operation:shopify-search-products](operation:shopify-search-products.md) | steps | Execute registered tool shopify-search-products; return its transport outcome. |
| [operation:shopify-search-policies](operation:shopify-search-policies.md) | steps | Execute registered tool shopify-search-policies; return its transport outcome. |
| [operation:shopify-store-availability](operation:shopify-store-availability.md) | steps | Execute registered tool shopify-store-availability; return its transport outcome. |
| [operation:get-whatsapp-link](operation:get-whatsapp-link.md) | steps | Execute registered tool get-whatsapp-link; return its transport outcome. |
<!-- generated:end -->

## How to read these docs

Each flow page has a generated part (facts and charts, rewritten from `flows/shopify.flows.json`). Run `node scripts/flow-docs.mjs` after changing `flows/`. The other sets: [system](../system/README.md).
