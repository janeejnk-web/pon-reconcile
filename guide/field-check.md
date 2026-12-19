# A two-minute migration check

[Run the fictional multi-OLT example](https://janeejnk-web.github.io/pon-reconcile/#sites) · [മലയാളത്തിൽ വായിക്കുക](malayalam.md)

**Did the ONT move even though its port number stayed the same?** In the example, port 07 exists on two OLTs. Comparing only the port would hide the move.

| Fictional serial | Before | After | Expected result |
| --- | --- | --- | --- |
| DEMO00000001 | North / 0 / 1 / 07 | South / 0 / 1 / 07 | Moved |
| DEMO00000002 | North / 0 / 1 / 08 | North / 0 / 1 / 08 | Unchanged |
| DEMO00000003 | South / 0 / 2 / 09 | Slot missing | Matched, location unknown |

## Verify it yourself

1. In the example, select **Moved**. The only change should be from North to South. The first serial is printed in one file and represented as bytes in the other.
2. Select **Save summary**. The printable file should still include all three groups, even while the table is filtered. It excludes device and site details.
3. Select **Export CSV**. It should contain only the move, with the original serials, locations and data record numbers.
4. Select **Use my files** to clear the demo. For repeatable tests, use the two fictional files [before](../examples/sites-before.csv) and [after](../examples/sites-after.csv).

## When using authorized exports

- Download the [offline file](https://github.com/janeejnk-web/pon-reconcile/releases/latest/download/pon-reconcile.html) and open it locally. Use an approved device and keep both inputs and detailed reports private.
- Compare the same area and equipment. If coverage changed, re-export comparable inventories before treating records as missing.
- Keep serials as text and choose the GPON serial field. Do not use a MAC address, a subscriber ID or a local ONT number.
- Compare equivalent location fields in the same order. Combine OLT, frame, slot and port when available. A combined F/S/P field and a bare port can have different meanings.
- Review duplicate and invalid entries first. Missing from an export does not prove a disconnection. A changed label does not prove a physical move.
- Check any discrepancies in your authorized management system. This tool makes no network changes.

[Report an issue with fictional examples](https://github.com/janeejnk-web/pon-reconcile/issues/new/choose). Never include a real export, device serial or customer detail in a public issue.
