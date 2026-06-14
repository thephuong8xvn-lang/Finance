"""Tham do nhanh API vnstock cho P2.2 (xoa sau khi xong)."""
import warnings

warnings.filterwarnings("ignore")

from vnstock.api.financial import Finance

df = Finance(symbol="HPG", source="VCI", show_log=False).income_statement(
    period="quarter", lang="en"
)
for _, r in df.iterrows():
    print(f"{str(r.get('item_en'))[:70]:70s} | {r[df.columns[3]]}")
