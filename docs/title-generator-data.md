# Title Generator files Harry supplies

Headers are matched after trimming, lowercasing, and removing spaces, punctuation, and symbols. `Part Number`, `part_number`, and `part-number` are the same column. Any other column is kept as an attribute on a product row. Blank rows are skipped. A data row missing a required value is counted as invalid and is not saved.

Each upload has a **Download CSV template** button. The files below are those templates: required columns first, then the optional columns, with two or three example rows. A `Color/Finish` cell may list alternatives separated by ` | `; the title uses the first one. A size such as `14 Inch` is read as 14, so the title says `14"` or `14 inch` rather than `14 Inch inch`. A fitment year range is stored as one row per year, and the preview says how many stored rows came from how many lines.

- [Products](title-generator-templates/products.csv) — VPN required; Brand, Category, and every other column optional. The Coast to Coast workbook uploads as-is: a banner row is skipped, `Keystone VPN` is preferred, `PIES Part Number` is kept as an alternate, `Our Category` falls back to `Part Type`, and `Manufacturer Brand` is never the listing brand.
- [Fitment](title-generator-templates/fitment.csv) — Part, Make, and Model required; Submodel and Years optional. The fitment workbook uploads as-is and uses the `Sema Data` tab, or `1-By Row` if that tab is missing. Derived description, title, and SEO tabs are not imported.
- [Vehicles](title-generator-templates/vehicles.csv) — Year, Make, and Model required; VehicleType, Submodel, and BodyType optional
- [Existing titles](title-generator-templates/existing-titles.csv) — Brand, SKU, and Title required; Marketplace optional. The multi-tab title workbook, a brand-tab CSV, and the Amazon Dynamic Sheet export are accepted. Dynamic Sheet `title` values are live existing titles.
- [Bulk request](title-generator-templates/bulk-request.csv) — VPN required; Marketplace, Brand, Marketplace SKU, and Fitment optional

## Product rows

Required:

| Column | Accepted headers |
| --- | --- |
| VPN | `VPN`, `Part`, `Part Number`, `Part No`, `SKU`, `Keystone VPN`, `Keystone Part Number`, `Keystone PN`, `PIES Part Number`. When both Keystone and PIES values exist, Keystone VPN is the key and PIES is kept as an alternate. A blank Keystone VPN falls back to PIES Part Number. |

Optional:

| Column | Accepted headers |
| --- | --- |
| Brand | `Brand`. `Our Listed Brands` is stored as metadata only. A blank listed-brand cell does not block generation for the brand chosen in the generator. `Manufacturer Brand` is never the listing brand. |
| Category | `Our Category`, `Category`, `Cat`. When those are blank, `Part Type` is normalized into a listing noun such as `Door Handle Covers`. |
| Attributes | Every other non-empty column, stored under the header text as uploaded. Spreadsheet errors such as `#ERROR!` and `#PAGE_NOT_FOUND` are ignored. |

Example:

```csv
VPN,Brand,Category,Size,Style,Color,Product,Pack
WS17,OxGord,Wheel Skins,17",Snap-On,Black,Rim Covers,4-Pack
```

## SEMA fitment

Required:

| Column | Accepted headers |
| --- | --- |
| Part | `Part`, `VPN`, `Part Number`, `Part No`, `Keystone VPN`, `Keystone PN`, `PIES Part Number` |
| Make | `Make` |
| Model | `Model` |

Optional:

| Column | Accepted headers |
| --- | --- |
| Trim | `Trim`, `Submodel` |
| Years | `Year`, `Years`, `Year Start`, `From Year` / `To Year` |

A year cell may be one year (`2025`) or a range (`2025-2026`, `1998-02`). A range becomes one stored row per year. With no year column, or a blank year, the row is stored with year `0`. `Sema Data` stores one row per year, so a gap such as 2019 stays a gap. Part numbers join to products even when one side has an `IWC` or `CCI` prefix. If a replacement upload would drop fitment for parts that already have it, the preview warns and can keep the existing rows for those parts.

Example:

```csv
Part,Make,Model,Submodel,Years
WS17,Nissan,Frontier,SV,2025-2026
```

## ACES vehicles

Required:

| Column | Accepted headers |
| --- | --- |
| Year | `Year` |
| Make | `Make` |
| Model | `Model` |

Optional:

| Column | Accepted headers |
| --- | --- |
| Vehicle type | `VehicleType`, `Type` |
| Submodel | `Submodel`, `Trim` |
| Body type | `BodyType`, `Body` |

`BodyType` `Sport Utility` is read as SUV. `Van` stays Van, `Car` stays Car, and anything else is Truck.

Example:

```csv
Year,Make,Model,VehicleType,Submodel,BodyType
2025,Nissan,Frontier,Truck,SV,Sport Utility
```

## Existing titles

Required:

| Column | Accepted headers |
| --- | --- |
| Brand | `Brand`, `brand_name`. A multi-tab workbook uses the tab name. A brand-tab CSV can use the filename. |
| SKU | `Keystone part number`, `Keystone PN`, `SKU`, `Part`, `VPN`, `Part Number`, `Marketplace SKU`, `Listing SKU` |
| Title | `Title (live)`, `Title`, `Existing Title`. `Proposed new title` is ignored. Dynamic Sheet `title` values are treated as live titles. Rows whose title is a scraper error such as `#ERROR!` or `#PAGE_NOT_FOUND` are skipped. |

Optional:

| Column | Accepted headers |
| --- | --- |
| Marketplace | `Marketplace`, `Channel` |

OxGord, Fuel Rider, MotorUP America, and Cabrillo are compared with each other. Stored `MotorUp America` rows still match. Two titles from the same brand are not reported as duplicates. Unlisted rows and blank live titles are skipped and counted per brand. Unverified MotorUP recovery files are not imported.

Example:

```csv
Brand,Marketplace SKU,Marketplace,Title
Fuel Rider,FR-1,Amazon,OxGord 17" Snap-On Black Rim Covers for 2025-2026 Nissan Frontier SV 4-Pack
```

## Bulk request

Required:

| Column | Accepted headers |
| --- | --- |
| VPN | `VPN`, `Part`, `Part Number` |

Optional:

| Column | Accepted headers | When the column is missing |
| --- | --- | --- |
| Marketplace | `Marketplace` | Amazon |
| Brand | `Brand` | Blank, and the product row's brand is used |
| Marketplace SKU | `Marketplace SKU`, `SKU` | Blank |
| Fitment | `Fitment`, `Fitment Specific/Universal`, `Fitment Mode` | Blank uses Specific, and falls back to Universal when that product has no fitment. A value starting with `spec` stays Specific. A value starting with `univ` is Universal |

Example:

```csv
Marketplace,Brand,Marketplace SKU,VPN,Fitment Specific/Universal
Amazon,OxGord,OX-WS17,WS17,Specific
Walmart,MotorUP America,MU-1,WS17,Universal
```

## Where the files are stored

Uploaded rows are saved in the `rapid-revver` bucket under `title-data/` (`products/`, `fitment/`, `vehicles/`, `presets/`, `titles/`, and `backups/`). The app reads them on the server and does not publish object links.

No new Vercel variables are required. The preferred set is `B2_DATA_BUCKET`, `B2_DATA_KEY_ID`, `B2_DATA_APP_KEY`, and `B2_DATA_ENDPOINT` (the CSV/data key), plus `B2_REGION`. `DATA_B2_BUCKET` overrides the bucket. A key is the first complete pair of `DATA_B2_KEY_ID`/`DATA_B2_APP_KEY`, then `B2_DATA_KEY_ID`/`B2_DATA_APP_KEY`, then `B2_IMAGE_KEY_ID`/`B2_IMAGE_APP_KEY`. An id from one pair is never used with a secret from another. `DATA_B2_ENDPOINT` overrides `B2_DATA_ENDPOINT`, then `B2_IMAGE_ENDPOINT`, then `https://s3.us-west-004.backblazeb2.com`. `DATA_B2_PREFIX` defaults to `title-data/`.
