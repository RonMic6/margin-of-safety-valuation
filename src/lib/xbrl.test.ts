import { describe, expect, it } from 'vitest';
import { parseInstance } from './xbrl';

// מבנה של קובץ instance כפי ש‑EDGAR מפיק אותו: הקשרים בלי קידומת, מקטע עם ממד, יחידת מנה, ומספר שמופיע פעמיים
const XML = `<?xml version="1.0" encoding="utf-8"?>
<xbrl xmlns="http://www.xbrl.org/2003/instance" xmlns:ifrs-full="https://xbrl.ifrs.org/taxonomy/2025-03-27/ifrs-full" xmlns:dei="http://xbrl.sec.gov/dei/2025">
  <context id="FY25"><entity><identifier scheme="http://www.sec.gov/CIK">0001844450</identifier></entity><period><startDate>2024-10-01</startDate><endDate>2025-09-30</endDate></period></context>
  <context id="AsOf25"><entity><identifier scheme="http://www.sec.gov/CIK">0001844450</identifier></entity><period><instant>2025-09-30</instant></period></context>
  <context id="FY25_seg"><entity><identifier scheme="http://www.sec.gov/CIK">0001844450</identifier><segment><xbrldi:explicitMember dimension="ifrs-full:SegmentsAxis">elva:BatteryMember</xbrldi:explicitMember></segment></entity><period><startDate>2024-10-01</startDate><endDate>2025-09-30</endDate></period></context>
  <unit id="USD"><measure>iso4217:USD</measure></unit>
  <unit id="Shares"><measure>xbrli:shares</measure></unit>
  <unit id="USDPerShare"><divide><unitNumerator><measure>iso4217:USD</measure></unitNumerator><unitDenominator><measure>xbrli:shares</measure></unitDenominator></divide></unit>
  <ifrs-full:Revenue contextRef="FY25" decimals="-3" id="f1" unitRef="USD">63826000</ifrs-full:Revenue>
  <ifrs-full:Revenue contextRef="FY25" decimals="-3" id="f2" unitRef="USD">63826000</ifrs-full:Revenue>
  <ifrs-full:Revenue contextRef="FY25_seg" decimals="-3" id="f3" unitRef="USD">50000000</ifrs-full:Revenue>
  <ifrs-full:CashFlowsFromUsedInOperatingActivities
      contextRef="FY25"
      decimals="-3"
      id="f4"
      unitRef="USD">-1717000</ifrs-full:CashFlowsFromUsedInOperatingActivities>
  <ifrs-full:Assets contextRef="AsOf25" decimals="-3" id="f5" unitRef="USD">63931000</ifrs-full:Assets>
  <ifrs-full:WeightedAverageShares contextRef="FY25" decimals="0" id="f6" unitRef="Shares">35000000</ifrs-full:WeightedAverageShares>
  <ifrs-full:BasicEarningsLossPerShare contextRef="FY25" decimals="2" id="f7" unitRef="USDPerShare">0.05</ifrs-full:BasicEarningsLossPerShare>
  <ifrs-full:Borrowings contextRef="AsOf25" id="f8" unitRef="USD" xsi:nil="true"/>
  <dei:DocumentPeriodEndDate contextRef="FY25" id="f9">2025-09-30</dei:DocumentPeriodEndDate>
</xbrl>`;

describe('parseInstance', () => {
  const out = parseInstance(XML, { accn: '0001753926-25-001917', form: '40-F', filed: '2025-12-19' });
  const ifrs = out['ifrs-full'];

  it('קורא עובדה של תקופה ושל נקודת זמן, עם פרטי ההגשה', () => {
    expect(ifrs.Revenue.USD).toEqual([
      { start: '2024-10-01', end: '2025-09-30', val: 63826000, accn: '0001753926-25-001917', fy: 2025, fp: '', form: '40-F', filed: '2025-12-19' },
    ]);
    expect(ifrs.Assets.USD[0]).toMatchObject({ end: '2025-09-30', val: 63931000 });
    expect(ifrs.Assets.USD[0].start).toBeUndefined();
  });

  it('מדלג על פילוח לפי ממד ועל כפילויות, וקורא מספר שלילי שמפוצל על כמה שורות', () => {
    expect(ifrs.Revenue.USD).toHaveLength(1);
    expect(ifrs.CashFlowsFromUsedInOperatingActivities.USD[0].val).toBe(-1717000);
  });

  it('מזהה יחידות של מניות ושל סכום למניה, ומדלג על ערך ריק ועל טקסט', () => {
    expect(ifrs.WeightedAverageShares.shares[0].val).toBe(35000000);
    expect(ifrs.BasicEarningsLossPerShare['USD/shares'][0].val).toBe(0.05);
    expect(ifrs.Borrowings).toBeUndefined();
    expect(out.dei).toBeUndefined();
  });
});
