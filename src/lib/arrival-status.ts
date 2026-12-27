interface ArrivalStatusSnapshot {
  tagId?: string | null;
  status?: string | null;
  assignedHospital?: string | null;
  arrivedHospital?: string | null;
  arrivedAt?: string | null;
}

export function isArrivalQuestion(text: string) {
  return /पहु(?:ँ|ं)?च|\b(?:arriv(?:e[ds]?|ing|al)|reach(?:ed|es)?|status)\b/iu.test(text);
}

// Handle short arrival checks locally. Instructions and open-ended queries stay with the agent.
export function isQuickArrivalQuestion(input: string) {
  const question = input
    .trim()
    .replace(/^(?:(?:hey|okay)\s+)?sanjay[,\s]+|^\u0938\u0902\u091c\u092f[,\s\u0964]+/iu, "")
    .replace(/[?.!\u0964]+$/u, "")
    .trim();

  const englishSubject = "(?:the (?:patient|survivor)|this (?:patient|person)|they|he|she|SJ-\\d+)";
  const englishArrival = new RegExp(
    `^(?:(?:did|has|have) ${englishSubject} (?:arrive[ds]?(?: at (?:the )?hospital)?|reach(?:ed)? (?:the )?hospital)|(?:is|are) ${englishSubject} at (?:the )?hospital)$`,
    "i"
  );
  const hindiArrival = /^\u0915\u094d\u092f\u093e\s+(?:\u092f\u0947|\u092f\u0939|\u0935\u0939|\u092e\u0930\u0940(?:\u091c|\u095b)|\u0930\u094b\u0917\u0940|SJ-\d+)\s+\u0905\u0938\u094d\u092a\u0924\u093e\u0932\s+\u092a\u0939\u0941(?:\u0901|\u0902)?\u091a\s+(?:\u0917\u090f|\u0917\u092f\u0947|\u0917\u092f\u093e|\u0917\u0908|\u0917\u092f\u0940|\u091a\u0941\u0915\u0947|\u091a\u0941\u0915\u093e|\u091a\u0941\u0915\u0940)(?:\s+\u0939(?:\u0948|\u0948\u0902))?$/iu;
  return englishArrival.test(question) || hindiArrival.test(question);
}

export function arrivalStatusReply(c: ArrivalStatusSnapshot, utterance: string) {
  const requestedTag = utterance.match(/\bSJ-\d+\b/i)?.[0].toUpperCase();
  if (requestedTag && requestedTag !== c.tagId?.toUpperCase()) {
    return {
      intent: "status_check",
      replyHi: `अस्पताल पहुँचने की स्थिति देखने के लिए ${requestedTag} चुनें।`,
      replyEn: `Select ${requestedTag} to check its hospital arrival status.`,
      evidence: "[STATUS · SELECT_CASE]",
      observation: null,
      action: null,
    };
  }
  const status = c.status ?? "CAPTURED";
  const arrived = status === "ARRIVED_QR_VERIFIED" && c.arrivedHospital && c.arrivedAt;
  const accepted = (status === "ACCEPTED" || status === "RE_ACKNOWLEDGED") && c.assignedHospital;
  return {
    intent: "status_check",
    replyHi: arrived
      ? `हाँ। ${c.arrivedHospital} ने ${c.arrivedAt} पर क्यूआर स्कैन से पहुँचने की पुष्टि की।`
      : accepted
        ? "अभी नहीं। अस्पताल ने अनुरोध स्वीकार किया है। पहुँचने की क्यूआर पुष्टि अभी बाकी है।"
        : "अस्पताल पहुँचने की क्यूआर पुष्टि अभी बाकी है।",
    replyEn: arrived
      ? `${c.arrivedHospital} verified arrival of ${c.tagId ?? "the patient"} by QR at ${c.arrivedAt}.`
      : accepted
        ? `${c.assignedHospital} accepted the request. QR arrival confirmation is still pending.`
        : "QR arrival confirmation is still pending.",
    evidence: arrived
      ? "[STATUS · ARRIVED_QR_VERIFIED]"
      : `[STATUS · ${status === "ARRIVED_QR_VERIFIED" ? "PENDING" : status}]`,
    observation: null,
    action: null,
  };
}

