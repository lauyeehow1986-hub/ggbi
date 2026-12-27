"""
Workstream C — Microsoft Fabric Semantic Link (SemPy) Hybrid Upstream Template.
Runs heavy iterative statistical models upstream in a Fabric Notebook and writes
tidy output tables back into the Lakehouse / Semantic Model so ggBI Studio renders
instantly inside Power BI's 100 MB client visual sandbox.
"""


def build_tidy_clinical_summary_example(dataset_name: str = "Clinical_Trial_Semantic_Model"):
    import sempy.fabric as fabric
    from sempy.fabric import FabricDataFrame

    # 1. Read Power BI Semantic Model table into metadata-preserving FabricDataFrame
    adtte = fabric.read_table(dataset_name, "ADTTE")
    df = FabricDataFrame(adtte, dataset=dataset_name)

    # 2. Augment with semantic model DAX measure if required
    # df = df.add_measure("Total Randomized Patients")

    # 3. Compute upstream outputs (e.g., SHAP values, Cox PH predictions, or large UMAP coords)
    #    and persist a compact Delta table to OneLake for DirectLake / Import consumption by ggBI Studio.
    summary = df.head(100)
    return summary
