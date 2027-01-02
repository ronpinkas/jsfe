export {compileNamedFunctions} from './named-functions.js';
import {continuationSafetyProtocol} from '../forms/continuation-safety.js';
import {contextualResponseProtocol,validateFormResponse,hasFormResponse} from './contextual-response.js';
import {formProposalPolicy,stageFormProposal,nextFormProposal,formProposalReadings,bindFormProposal,retireStaleFormProposal,decideFormProposal,commitFormProposals,settleFormProposalValidation} from './form-proposals.js';
import {formProposalProtocol,validateFormProposalPolicy,validateFormProposalDescriptor,formProposalDescriptor} from './proposal-contract.js';
import {cancelFormTask,clearFormMisses,formNoOwner,missFormInput,formMustComplete,formInputPrompt,formUserDescriptionSource,formGate,formConcernLine,formFirstLine,formAcknowledges,consumeFormFeedback,exactConfirmationLine,recordConfirmOutcome,formInputSpec,keepFormLine,deferFormClarification,takeFormClarification,formClarificationKept,clearFormLines,formConversationOutcome} from './form-conversation.js';
import { takeChoiceOffer } from './choice-offer.js';
import { registerSendable, sendables, chatTranscript, conversationCopy, CONVERSATION_KEY, WEB_LINK_KEY } from './sendables.js';
import { consumeActionReceipt, authorizeFormActionRetry, formSignature, selectFormAction, confirmFormRevision, prepareFormAction, actionConfirmationValid, beginFormAction, finishFormAction, actionGateVerified } from './form-actions.js';
/**
 * jsfe/helpers — the functions JSFE's system flows call from expressions, in ONE place for every host: reading an
 * answer (matchesChoice, pickChoice, isAnswer, readEmail, readIdentifier, amountInAnswer, matchInputs …), saying
 * values (amountToSpeech, phoneToSpeech, dateToWords, last4, urlToSpeech …), schedules and appointment times, checking shapes and one-time codes. Pure: no credentials,
 * no network, no host state beyond the container a caller passes in.
 *
 * The engine does not register them by itself. A host lists them among its approved functions, usually all at once:
 *
 *   import { STANDARD_FUNCTIONS } from 'jsfe/helpers';
 *   new WorkflowEngine(logger, aiCallback, flows, tools, { ...STANDARD_FUNCTIONS, ...hostFunctions }, …);
 *
 * Functions that need credentials or the network (sending a text or an email, geocoding, a store's API) belong to the
 * host.
 */
import { sourceNeedsLoad, beginSourceRefresh, completeSourceRefresh, pickProviderQuestion } from './form-sources.js';
import { matchesChoice } from './matches-choice.js';
import {readMoneyAmount,isMoneyAmount,moneyIntentAllows,isPastPaymentStatement,isPartialMoneyAnswer,validateMoneyOptions,sameMoney,statesCents} from './money.js';
import { ANSWER_WORDS, CONFIRM_WORDS, isAnswer, isAgentRequest, isExitRequest, isGlobalExit, isOtherRequest, isSpelledFragment, isAmountAnswer, amountInAnswer, pickChoice, pickWholeChoice, withoutPromptEcho, isReaderFiller } from './answer.js';
import { readEmail, emailWithoutEnding, emailEnding, emailSaid, contactArguments, contactAlone, contactAnswer, readPhone, readInternationalPhone, readIdentifier, last4, maskEmail, callerTextNumber, textDestination, callerIsInternational } from './contact.js';
import { normalizeAndFindCapture } from './capture.js';
import { anythingElse, goodbye, sayName, sorryNotCaught, yesNoKeys, channelVerb } from './phrases.js';
import { dateToWords } from './date-words.js';
import { agentHoursText, hoursPhrase, scheduleOpenNow, zipCovered, readWhen, whenOptions, openSlots, slotToWords, todayIn, minutesUntil, businessDaysPassed } from './schedule.js';
import { amountToSpeech } from './amount-to-speech.js';
import { validateCardNumber, validateExpiration } from './card-checks.js';
import { matchInputs, readFormAnswer, readArgument, groundAmount, saysConfirmWord, saysNoValue, confirmOutOfOrderLine, readInputProfile, formAcceptanceTrace } from './match-inputs.js';
import { moneyPlanGroup, currentFormReadings, sameMoneyReading, resolveFormInputs, formInputApplies, formInputFilled, nextFormInput, formInputChain, openFormInstance, validateFormIncompleteOutcome, formIncompleteOutcome, validateFormExhaustion, exhaustFormInput, formInitialReadings, orderFormReadings, proposedFormValues, applyFormValidation, formReadingDependencies, exclusiveFormReadings, enrichFormMatches, expandFormActivations, settleFormActivations, rememberFormArguments, resetFormInputs, hasFormValue, formPath, formValuesEqual, formReadingReady, formReadingRelevant, formPreparation, queueFormReadings, pendingFormReadings, formWorkLimit,answerResetsFormReplays, rejectFormReadings, invalidateFormInputs, acceptFormReadings, formInstanceApplies, formAnswerNeedsGate, formParentResume, closeFormInstance } from './form-state.js';
import { checkOtp, clearOtp, maskDestination, validateOTP, OTP_EXPIRY_MS } from './otp-check.js';
import { validateDigits, validatePhone, validateEmail } from './validators.js';
import { joinSpokenDigits, spokenDigitsText, wholeSpokenNumber, numberAlone } from './spoken-digits.js';
import { findNumbers, assignNumbers, joinSpokenNumbers } from './numbers.js';
import { addressDraft } from './address.js';
import { matchStore, storeCitySearch, storeCityProposal, storeCityDeclined } from './store-city.js';
import { soundAlikes, nearerSoundAlikes } from './sound-alikes.js';
import { urlToSpeech, textWithUrlToSpeech } from './url-speech.js';
import { phoneToSpeech } from './phone-to-speech.js';

export {
   continuationSafetyProtocol,cancelFormTask, contextualResponseProtocol,validateFormResponse,hasFormResponse,
   formProposalPolicy,stageFormProposal,nextFormProposal,formProposalReadings,bindFormProposal,retireStaleFormProposal,decideFormProposal,commitFormProposals,settleFormProposalValidation,formProposalProtocol,validateFormProposalPolicy,validateFormProposalDescriptor,formProposalDescriptor,
   clearFormMisses,formNoOwner,missFormInput,formMustComplete,formInputPrompt,formUserDescriptionSource,formGate,formConcernLine,formFirstLine,formAcknowledges,consumeFormFeedback,exactConfirmationLine,recordConfirmOutcome,formInputSpec,keepFormLine,deferFormClarification,takeFormClarification,formClarificationKept,clearFormLines,formConversationOutcome,
   readMoneyAmount, isMoneyAmount, moneyIntentAllows, isPastPaymentStatement, isPartialMoneyAnswer, validateMoneyOptions, sameMoney, statesCents, moneyPlanGroup, currentFormReadings, sameMoneyReading, takeChoiceOffer, saysConfirmWord, saysNoValue, confirmOutOfOrderLine, matchesChoice, ANSWER_WORDS, CONFIRM_WORDS, isAnswer, isAgentRequest, isExitRequest, isGlobalExit, isOtherRequest, isSpelledFragment, isAmountAnswer, amountInAnswer,
   pickChoice, pickWholeChoice, withoutPromptEcho, isReaderFiller, readEmail, emailWithoutEnding, emailEnding, emailSaid, contactArguments, contactAlone, contactAnswer, readPhone, readInternationalPhone, readIdentifier, last4, maskEmail, callerTextNumber, textDestination,
   callerIsInternational, normalizeAndFindCapture, anythingElse, goodbye, sayName, sorryNotCaught, yesNoKeys, channelVerb, dateToWords, agentHoursText, hoursPhrase, scheduleOpenNow, zipCovered, readWhen, whenOptions, openSlots, slotToWords, todayIn, minutesUntil, businessDaysPassed, amountToSpeech, phoneToSpeech, validateCardNumber,
   validateExpiration, consumeActionReceipt, authorizeFormActionRetry, formSignature, selectFormAction, confirmFormRevision, prepareFormAction, actionConfirmationValid, beginFormAction, finishFormAction, actionGateVerified, sourceNeedsLoad, beginSourceRefresh, completeSourceRefresh, pickProviderQuestion, matchInputs, readFormAnswer, readArgument, groundAmount, joinSpokenNumbers, findNumbers, assignNumbers, addressDraft, matchStore, storeCitySearch, storeCityProposal, storeCityDeclined, soundAlikes, nearerSoundAlikes, readInputProfile, formAcceptanceTrace, resolveFormInputs, formInputApplies, formInputFilled, nextFormInput, formInputChain, openFormInstance, validateFormIncompleteOutcome, formIncompleteOutcome, validateFormExhaustion, exhaustFormInput, formInitialReadings, orderFormReadings, proposedFormValues, applyFormValidation, formReadingDependencies, exclusiveFormReadings, enrichFormMatches, expandFormActivations, settleFormActivations, rememberFormArguments, resetFormInputs, hasFormValue, formPath, formValuesEqual, formReadingReady, formReadingRelevant, formPreparation, queueFormReadings, pendingFormReadings, formWorkLimit,answerResetsFormReplays, rejectFormReadings, invalidateFormInputs, acceptFormReadings, formInstanceApplies, formAnswerNeedsGate, formParentResume, closeFormInstance, checkOtp, clearOtp, maskDestination, validateOTP, OTP_EXPIRY_MS, validateDigits, validatePhone, validateEmail,
   urlToSpeech, textWithUrlToSpeech, joinSpokenDigits, spokenDigitsText, wholeSpokenNumber, numberAlone, registerSendable, sendables, chatTranscript, conversationCopy, CONVERSATION_KEY, WEB_LINK_KEY,
};

/** The functions flows call by name, ready to spread into a host's approved functions. */
export const STANDARD_FUNCTIONS = {
   continuationSafetyProtocol,cancelFormTask, contextualResponseProtocol,validateFormResponse,hasFormResponse,
   formProposalPolicy,stageFormProposal,nextFormProposal,formProposalReadings,bindFormProposal,retireStaleFormProposal,decideFormProposal,commitFormProposals,settleFormProposalValidation,formProposalProtocol,validateFormProposalPolicy,validateFormProposalDescriptor,formProposalDescriptor,
   clearFormMisses,formNoOwner,missFormInput,formMustComplete,formInputPrompt,formUserDescriptionSource,formGate,formConcernLine,formFirstLine,formAcknowledges,consumeFormFeedback,exactConfirmationLine,recordConfirmOutcome,formInputSpec,keepFormLine,deferFormClarification,takeFormClarification,formClarificationKept,clearFormLines,formConversationOutcome,
   readMoneyAmount, isMoneyAmount, moneyIntentAllows, isPastPaymentStatement, isPartialMoneyAnswer, validateMoneyOptions, sameMoney, statesCents, moneyPlanGroup, currentFormReadings, sameMoneyReading, takeChoiceOffer, saysConfirmWord, confirmOutOfOrderLine, matchesChoice, isAnswer, isAgentRequest, isExitRequest, isGlobalExit, isOtherRequest, isSpelledFragment, isAmountAnswer, amountInAnswer, pickChoice, pickWholeChoice, withoutPromptEcho, isReaderFiller,
   readEmail, emailWithoutEnding, emailEnding, emailSaid, contactArguments, contactAlone, contactAnswer, readPhone, readInternationalPhone, readIdentifier, last4, maskEmail, callerTextNumber, textDestination, callerIsInternational,
   normalizeAndFindCapture, anythingElse, goodbye, sayName, sorryNotCaught, yesNoKeys, channelVerb, dateToWords, hoursPhrase, scheduleOpenNow, zipCovered, readWhen, whenOptions, openSlots, slotToWords, todayIn, minutesUntil, businessDaysPassed, amountToSpeech, phoneToSpeech, validateCardNumber, validateExpiration, consumeActionReceipt, authorizeFormActionRetry, formSignature, selectFormAction, confirmFormRevision, prepareFormAction, actionConfirmationValid, beginFormAction, finishFormAction, actionGateVerified, sourceNeedsLoad, beginSourceRefresh, completeSourceRefresh, pickProviderQuestion, matchInputs, readFormAnswer, readArgument, groundAmount, joinSpokenNumbers, findNumbers, assignNumbers, addressDraft, matchStore, storeCitySearch, storeCityProposal, storeCityDeclined, soundAlikes, nearerSoundAlikes, readInputProfile, formAcceptanceTrace, resolveFormInputs, formInputApplies, formInputFilled, nextFormInput, formInputChain, openFormInstance, validateFormIncompleteOutcome, formIncompleteOutcome, validateFormExhaustion, exhaustFormInput, formInitialReadings, orderFormReadings, proposedFormValues, applyFormValidation, formReadingDependencies, exclusiveFormReadings, enrichFormMatches, expandFormActivations, settleFormActivations, rememberFormArguments, resetFormInputs, hasFormValue, formPath, formValuesEqual, formReadingReady, formReadingRelevant, formPreparation, queueFormReadings, pendingFormReadings, formWorkLimit,answerResetsFormReplays, rejectFormReadings, invalidateFormInputs, acceptFormReadings, formInstanceApplies, formAnswerNeedsGate, formParentResume, closeFormInstance,
   validateOTP, validateDigits, validatePhone, validateEmail, urlToSpeech, textWithUrlToSpeech, joinSpokenDigits, wholeSpokenNumber, numberAlone,
   registerSendable, sendables, chatTranscript, conversationCopy,
};
