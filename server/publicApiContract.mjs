// Consume the existing anonymous API projections, never raw database rows.
export function resolvePublicResource(kind, id, body) {
  if (body?.success !== true) return null;
  const matches = value => typeof value === 'string' && value.toLowerCase() === id.toLowerCase();
  if (kind === 'vehicle') {
    const row = body.data;
    return matches(row?.id ?? row?._id) && ['available','sold'].includes(row.status) ? row : null;
  }
  if (kind === 'dealer') {
    const row = body.data;
    return matches(row?.id) && row.publiclyVisible === true && row.verified === true ? row : null;
  }
  if (kind === 'auction') {
    const auction = body.auction;
    return matches(auction?.carId) && matches(auction?.car?._id ?? auction?.car?.id)
      ? {...auction.car, publicAuctionStatus: auction.status} : null;
  }
  return null;
}
