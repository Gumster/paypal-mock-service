const DECLINE_RESPONSES = {
  instrument_declined: {
    httpStatus: 422,
    name: 'UNPROCESSABLE_ENTITY',
    details: [{ issue: 'INSTRUMENT_DECLINED', description: 'The instrument presented was either declined by the processor or bank, or it can\'t be used for this payment.' }],
    message: 'The requested action could not be performed, semantically incorrect, or failed business validation.',
  },
  insufficient_funds: {
    httpStatus: 422,
    name: 'UNPROCESSABLE_ENTITY',
    details: [{ issue: 'INSTRUMENT_DECLINED', description: 'Insufficient funds.' }],
    message: 'The requested action could not be performed, semantically incorrect, or failed business validation.',
  },
  expired_card: {
    httpStatus: 422,
    name: 'UNPROCESSABLE_ENTITY',
    details: [{ issue: 'CARD_EXPIRED', description: 'The card is expired.' }],
    message: 'The requested action could not be performed, semantically incorrect, or failed business validation.',
  },
  cvv_failure: {
    httpStatus: 422,
    name: 'UNPROCESSABLE_ENTITY',
    details: [{ issue: 'CVV_FAILURE', description: 'The CVV provided does not match.' }],
    message: 'The requested action could not be performed, semantically incorrect, or failed business validation.',
  },
  three_d_secure_required: {
    httpStatus: 422,
    name: 'UNPROCESSABLE_ENTITY',
    details: [{ issue: 'PAYER_ACTION_REQUIRED', description: '3D Secure authentication is required.' }],
    message: 'The requested action could not be performed, semantically incorrect, or failed business validation.',
    links: [{ href: 'https://www.sandbox.paypal.com/checkoutnow?token=3DS_REQUIRED', rel: 'payer-action', method: 'GET' }],
  },
};

function buildDeclineResponse(scenario) {
  return DECLINE_RESPONSES[scenario] || null;
}

module.exports = { buildDeclineResponse };
