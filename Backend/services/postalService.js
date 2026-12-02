async function lookupPostalCode(pincode) {
  const response = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, { signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error(`Postal lookup returned HTTP ${response.status}.`);
  const payload = await response.json();
  const postOffices = payload?.[0]?.Status === "Success" ? payload[0].PostOffice : null;
  const office = postOffices?.find((item) => item.DeliveryStatus === "Delivery") || postOffices?.[0];
  if (!office) return null;
  return {
    city: String(office.District || office.Block || office.Name || "").trim(),
    state: String(office.State || "").trim(),
    postOffice: String(office.Name || "").trim(),
  };
}

module.exports = { lookupPostalCode };
