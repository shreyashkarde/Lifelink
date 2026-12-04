import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { runFullNagpurDistrictIngestion } from '../services/nagpurIngestionEngine';

async function main() {
  console.log('=== LifeLink Nagpur District Healthcare Data Ingestion ===');
  console.log('Targets: All 14 talukas of Nagpur District (Urban, Rural & Villages)');
  console.log('Sources: Institutional Registry, District Administration Nagpur NIC (Hospitals & Rural PHCs), OpenStreetMap Overpass API, NMC/data.gov.in probes');

  const result = await runFullNagpurDistrictIngestion({
    actorId: 'cli-nagpur-ingestion',
    includeOverpass: true,
    includeGovPortals: true,
  });

  console.log('\n--- Per-Source Execution Summary ---');
  for (const s of result.sources) {
    console.log(
      `[${s.status}] ${s.sourceKey} (${s.sourceName}) -> discovered=${s.recordsDiscovered}, inserted=${s.recordsInserted}, updated=${s.recordsUpdated}, skippedVerified=${s.recordsSkipped}, duplicateFlags=${s.recordsFlaggedDuplicate}, doctors=${s.doctorsImported}, ambulances=${s.ambulancesImported}${s.errorMessage ? ` | note: ${s.errorMessage}` : ''}`
    );
  }

  console.log('\n--- District-Wide Totals ---');
  console.log(JSON.stringify({
    totalFacilities: result.analytics.totalFacilities,
    hospitalsCount: result.analytics.hospitalsCount,
    governmentHospitalsCount: result.analytics.governmentHospitalsCount,
    privateHospitalsCount: result.analytics.privateHospitalsCount,
    phcCount: result.analytics.phcCount,
    chcCount: result.analytics.chcCount,
    clinicsCount: result.analytics.clinicsCount,
    nursingHomesCount: result.analytics.nursingHomesCount,
    diagnosticCentresCount: result.analytics.diagnosticCentresCount,
    totalDoctors: result.analytics.totalDoctors,
    totalAmbulanceProviders: result.analytics.totalAmbulanceProviders,
    registeredAmbulanceVehicles: result.analytics.registeredAmbulanceVehicles,
    verifiedRecords: result.analytics.verifiedRecords,
    pendingVerificationRecords: result.analytics.pendingVerificationRecords,
    missingCoordinates: result.analytics.missingCoordinates,
    missingContactInfo: result.analytics.missingContactInfo,
    duplicateCandidates: result.analytics.duplicateCandidates,
    talukasCoveredCount: result.analytics.talukasCoveredCount,
  }, null, 2));

  console.log('\n--- 14-Taluka Coverage Matrix ---');
  for (const row of result.analytics.talukaCoverage) {
    console.log(
      `${row.taluka.padEnd(14)} | ${row.scope.padEnd(5)} | total=${String(row.totalFacilities).padStart(3)} | hosp=${String(row.hospitals).padStart(3)} | phc/chc=${String(row.phcsAndChcs).padStart(2)} | other=${String(row.clinicsLabsAndOther).padStart(3)} | amb=${String(row.ambulanceProviders).padStart(2)} | completeness=${row.completenessPct}%`
    );
  }

  const dataRootCandidates = [
    path.resolve(process.cwd(), '..', 'data'),
    path.resolve(process.cwd(), 'data'),
    path.resolve(process.cwd(), 'life link', 'data'),
  ];
  const baseDataDir = dataRootCandidates.find((d) => fs.existsSync(d)) || dataRootCandidates[0];
  const outDir = path.join(baseDataDir, 'imports', 'nagpur');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'last_ingestion_report.json');
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
  console.log(`\nSaved ingestion report to ${outPath}`);
}

main().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
