// SEPA credit transfer file (pain.001) for online banking: pays claims from the city's account.
import { sumAmounts, type Claim } from "./model";

const ESCAPED: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
/** Text inside XML; the bank takes at most 140 characters */
const xmlText = (text: string) => text.replace(/[&<>"]/g, char => ESCAPED[char]!).slice(0, 140);

export function sepaXml(claims: Claim[], debtor: { name: string; iban: string }): string {
  const now = new Date().toISOString();
  const debtorName = `<Nm>${xmlText(debtor.name)}</Nm>`;
  const totals = `<NbOfTxs>${claims.length}</NbOfTxs><CtrlSum>${sumAmounts(claims).toFixed(2)}</CtrlSum>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">',
    "  <CstmrCdtTrfInitn>",
    `    <GrpHdr><MsgId>ONEAIM-${Date.now()}</MsgId><CreDtTm>${now.slice(0, 19)}</CreDtTm>${totals}`
      + `<InitgPty>${debtorName}</InitgPty></GrpHdr>`,
    `    <PmtInf><PmtInfId>REIMB-${Date.now()}</PmtInfId><PmtMtd>TRF</PmtMtd>${totals}`,
    `      <ReqdExctnDt>${now.slice(0, 10)}</ReqdExctnDt><Dbtr>${debtorName}</Dbtr>`
      + `<DbtrAcct><Id><IBAN>${debtor.iban}</IBAN></Id></DbtrAcct>`
      + "<DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></DbtrAgt>",
    ...claims.map(claim => `      ${transfer(claim)}`),
    "    </PmtInf>",
    "  </CstmrCdtTrfInitn>",
    "</Document>",
    "",
  ].join("\n");
}

/** The claim's id as reference of the transfer; without hyphens, because the bank takes at most 35 characters */
const reference = (claim: Claim) => claim.id.replaceAll("-", "");

const transfer = (claim: Claim) => [
  "<CdtTrfTxInf>",
  `<PmtId><EndToEndId>${reference(claim)}</EndToEndId></PmtId>`,
  `<Amt><InstdAmt Ccy="EUR">${claim.amount.toFixed(2)}</InstdAmt></Amt>`,
  `<Cdtr><Nm>${xmlText(claim.holder ?? claim.who)}</Nm></Cdtr>`,
  `<CdtrAcct><Id><IBAN>${claim.iban}</IBAN></Id></CdtrAcct>`,
  `<RmtInf><Ustrd>${xmlText(`Auslagenerstattung ${claim.what}`)}</Ustrd></RmtInf>`,
  "</CdtTrfTxInf>",
].join("");
