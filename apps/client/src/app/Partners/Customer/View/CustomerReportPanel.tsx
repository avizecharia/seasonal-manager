import { CustomerSeasonReport, groupSaleRows } from '@seasonal-manager/shared-types';
import { formatMoney } from '@seasonal-manager/client-utils';
import { SaleTable } from '../../../Transactions/Sale/View/SaleTable';

export function CustomerReportPanel({ report, onClose }: { report: CustomerSeasonReport; onClose: () => void }) {
  return (
    <div className="form" role="region" aria-label="דו״ח לקוח">
      <h3>{report.customerName} - {report.seasonName ?? 'אין עונה קודמת'}</h3>
      {report.seasonName ? (
        <>
          <SaleTable sales={groupSaleRows(report.sales)} />
          <p>סה"כ רכישות בעונה: <strong>{formatMoney(report.totalAmount)}</strong></p>
        </>
      ) : (
        <p>לא נמצאה עונה מאותה קטגוריה בשנה הקודמת.</p>
      )}
      <p>יתרה נוכחית: <strong>{formatMoney(report.currentBalance)}</strong></p>
      <button type="button" className="secondary" onClick={onClose}>סגור</button>
    </div>
  );
}

