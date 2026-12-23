"""Pasa los datos del paquete de R `completejourney` a los CSV que lee `npm run backtest:restock`.

    pip install pyreadr pandas
    python scripts/completejourney-to-csv.py <carpeta con transactions.rds y products.rda>

Los dos archivos salen de https://github.com/bradleyboehmke/completejourney/tree/master/data (CC0).
Escribe `transaction_data.csv` y `product.csv` en la misma carpeta, que debe estar fuera del repo.
"""

import sys
from pathlib import Path

import pyreadr

folder = Path(sys.argv[1])

transactions = next(iter(pyreadr.read_r(str(folder / "transactions.rds")).values()))
timestamps = transactions["transaction_timestamp"]
days = (timestamps.dt.normalize() - timestamps.min().normalize()).dt.days + 1
transactions.assign(DAY=days).rename(
    columns={
        "household_id": "household_key",
        "basket_id": "BASKET_ID",
        "product_id": "PRODUCT_ID",
        "quantity": "QUANTITY",
        "sales_value": "SALES_VALUE",
    }
)[["household_key", "BASKET_ID", "DAY", "PRODUCT_ID", "QUANTITY", "SALES_VALUE"]].to_csv(
    folder / "transaction_data.csv", index=False
)

products = pyreadr.read_r(str(folder / "products.rda"))["products"]
products.rename(
    columns={
        "product_id": "PRODUCT_ID",
        "department": "DEPARTMENT",
        "product_category": "COMMODITY_DESC",
    }
)[["PRODUCT_ID", "DEPARTMENT", "COMMODITY_DESC"]].to_csv(folder / "product.csv", index=False)

print(f"{len(transactions):,} renglones, {transactions['household_id'].nunique():,} hogares")
