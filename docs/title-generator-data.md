# Title Generator files Harry supplies

Headers are matched after trimming, lowercasing, and removing spaces, punctuation, and symbols. `Part Number`, `part_number`, and `part-number` are the same column. Any other column is kept as an attribute on a product row. Blank rows are skipped. A data row missing a required value is counted as invalid and is not saved.

Each upload has a **Download CSV template** button. The files below are those templates: required columns first, then the optional columns, with two or three example rows. A `Color/Finish` cell may list alternatives separated by ` | `; the title uses the first one. A size such as `14 Inch` is read as 14, so the title says `14"` or `14 inch` rather than `14 Inch inch`. A fitment year range is stored as one row per year, and the preview says how many stored rows came from how many lines.

- [Products](title-generator-templates/products.csv) — VPN required; Brand, Category, and every other column optional
- [Fitment](title-generator-templates/fitment.csv) — Part, Make, and Model required; Submodel and Years optional
- [Vehicles](title-generator-templates/vehicles.csv) — Year, Make, and Model required; VehicleType, Submodel, and BodyType optional
- [Existing titles](title-generator-templates/existing-titles.csv) — Brand, SKU, and Title required; Marketplace optional
- [Bulk request](title-generator-templates/bulk-request.csv) — VPN required; Marketplace, Brand, Marketplace SKU, and Fitment optional

## Product rows

Required:

| Column | Accepted headers |
| --- | --- |
| VPN | `VPN`, `Part`, `Part Number`, `Part No`, `SKU` |

Optional:

| Column | Accepted headers |
| --- | --- |
| Brand | `Brand` |
| Category | `Category`, `Cat` |
| Attributes | Every other non-empty column, stored under the header text as uploaded |

Example:

```csv
VPN,Brand,Category,Size,Style,Color,Product,Pack
WS17,OxGord,Wheel Skins,17",Snap-On,Black,Rim Covers,4-Pack
```

## SEMA fitment

Required:

| Column | Accepted headers |
| --- | --- |
| Part | `Part`, `VPN`, `Part Number`, `Part No` |
| Make | `Make` |
| Model | `Model` |

Optional:

| Column | Accepted headers |
| --- | --- |
| Trim | `Trim`, `Submodel` |
| Years | `Year`, `Years`, `Year Start` |

A year cell may be one year (`2025`) or a range (`2025-2026`, `1998-02`). A range becomes one stored row per year. With no year column, or a blank year, the row is stored with year `0`.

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
| Brand | `Brand` |
| SKU | `SKU`, `Part`, `VPN`, `Part Number`, `Marketplace SKU` |
| Title | `Title`, `Existing Title` |

Optional:

| Column | Accepted headers |
| --- | --- |
| Marketplace | `Marketplace`, `Channel` |

OxGord, Fuel Rider, MotorUp America, and Cabrillo are compared with each other. Two titles from the same brand are not reported as duplicates.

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
| Fitment | `Fitment`, `Fitment Specific/Universal`, `Fitment Mode` | Specific. A value starting with `univ` is Universal |

Example:

```csv
Marketplace,Brand,Marketplace SKU,VPN,Fitment Specific/Universal
Amazon,OxGord,OX-WS17,WS17,Specific
Walmart,MotorUp America,MU-1,WS17,Universal
```

## Where the files are stored

Uploaded rows are saved in the `rapid-revver` bucket under `title-data/` (`products/`, `fitment/`, `vehicles/`, `presets/`, `titles/`, and `backups/`). The app reads them on the server and does not publish object links.

No new Vercel variables are required. The preferred set is `B2_DATA_BUCKET`, `B2_DATA_KEY_ID`, `B2_DATA_APP_KEY`, and `B2_DATA_ENDPOINT` (the CSV/data key), plus `B2_REGION`. `DATA_B2_BUCKET` overrides the bucket. A key is the first complete pair of `DATA_B2_KEY_ID`/`DATA_B2_APP_KEY`, then `B2_DATA_KEY_ID`/`B2_DATA_APP_KEY`, then `B2_IMAGE_KEY_ID`/`B2_IMAGE_APP_KEY`. An id from one pair is never used with a secret from another. `DATA_B2_ENDPOINT` overrides `B2_DATA_ENDPOINT`, then `B2_IMAGE_ENDPOINT`, then `https://s3.us-west-004.backblazeb2.com`. `DATA_B2_PREFIX` defaults to `title-data/`.
