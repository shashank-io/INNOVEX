# Diabetes Prediction Model

This directory contains the end-to-end machine learning workflow, dataset, and trained artifact for predicting diabetes from 8 demographic and clinical health measurements.

---

## Directory Contents

| File | Description |
| :--- | :--- |
| `diabetes_model.ipynb` | Jupyter notebook containing data exploration, mixed-type preprocessing (`ColumnTransformer`), model training, evaluation, benchmarking, and inference testing. |
| `data.csv` | Tabular dataset of **100,000 patient records** and **9 columns** (8 input features + 1 binary target) with **0 missing values**. |
| `diabetes_model.joblib` | Serialized scikit-learn `Pipeline` (`ColumnTransformer` + `RandomForestClassifier`) ready for inference. |
| `data.zip` | Compressed archive of the source dataset. |

---

## 1. The Big Picture (Layman's Summary vs. Technical Summary)

- **In Plain English:** Imagine reviewing 100,000 patient health profiles—including age, gender, BMI, smoking history, blood pressure, heart disease history, blood sugar (`blood_glucose_level`), and 3-month average blood sugar (`HbA1c_level`)—alongside whether each patient has diabetes. Because some inputs are words (like `"Female"` or `"never"`) and others are numbers (like `bmi = 29.5`), our system first translates the words into machine-readable flags and standardizes the numbers. It then trains a **Random Forest**—a committee of 100 independent decision trees—that votes on whether a new patient is likely to have diabetes.
- **In Technical Terms:** This is a **supervised binary classification** task (`diabetes` $\in \{0, 1\}$) trained on `data.csv` ($N = 100,000$, $d = 8$ raw features: 6 numeric, 2 categorical). The saved model is a scikit-learn `Pipeline` combining a `ColumnTransformer` (`StandardScaler` for numeric features + `OneHotEncoder(handle_unknown="ignore")` for categorical features) with a 100-tree `RandomForestClassifier`, evaluated on a stratified 80/20 hold-out test split ($n_{\text{test}} = 20,000$), achieving **97.01% accuracy**, **94.51% precision**, **68.88% recall**, and **0.9604 ROC-AUC**.

---

## 2. Dataset Overview

The dataset (`data.csv`) has **100,000 rows** and **9 columns**, with **no missing (`null`) values**.

### Class Imbalance (Target: `diabetes`)
- **No Diabetes (`0`):** 91,500 patients (91.50%)
- **Diabetes (`1`):** 8,500 patients (8.50%)

> **Why Class Balance Matters Here:** Because 91.5% of patients in the dataset do *not* have diabetes, a trivial model that blindly guesses "No Diabetes" for everyone would still score **91.5% accuracy**. For that reason, **Accuracy alone is misleading**, and we must evaluate the model using **Precision, Recall, F1-Score, ROC-AUC, and the Confusion Matrix**.

### Input Features (8 Columns: 6 Numeric + 2 Categorical)

| Feature | Type | Plain-English Meaning | Technical / Observed Values in Dataset |
| :--- | :--- | :--- | :--- |
| `gender` | Categorical | Patient's gender | `Female`, `Male`, `Other` |
| `smoking_history` | Categorical | Patient's smoking status | `No Info`, `current`, `ever`, `former`, `never`, `not current` |
| `age` | Numeric | Patient's age in years | Continuous float: `0.08` to `80.0` |
| `hypertension` | Numeric (Binary) | Whether the patient has high blood pressure | `0` (No), `1` (Yes) |
| `heart_disease` | Numeric (Binary) | Whether the patient has heart disease | `0` (No), `1` (Yes) |
| `bmi` | Numeric | Body Mass Index (weight-to-height ratio) | Continuous float: `10.01` to `95.69` |
| `HbA1c_level` | Numeric | Average blood sugar level over the past 2–3 months (%) | Continuous float: `3.5` to `9.0` |
| `blood_glucose_level` | Numeric | Blood sugar concentration at time of test (mg/dl) | Numeric: `80.0` to `300.0` |

---

## 3. Modeling Approach (Step-by-Step)

### Step 1: Exploratory Data Analysis (EDA)
- **Layman's Explanation:** We first verify that no fields are blank, count how many patients have diabetes vs. don't, and plot charts (a correlation heatmap for numeric columns and boxplots of `HbA1c_level`, `blood_glucose_level`, and `bmi`) to see how strongly each health metric separates diabetic from non-diabetic patients.
- **Technical Details:** Verified zero nulls via `df.isnull().sum()`, visualized target skew (`91,500` vs. `8,500`), computed the numeric Pearson correlation matrix (`df.select_dtypes(include='number').corr()`), and plotted class-conditional boxplots for `HbA1c_level`, `blood_glucose_level`, and `bmi`.

### Step 2: Train / Test Split (80% / 20%)
- **Layman's Explanation:** We set aside **20% of the patients (20,000 records)** as an unseen test group and train the model only on the remaining **80% (80,000 records)**. Using **stratified splitting** guarantees that both groups keep the exact same 8.5% diabetes rate.
- **Technical Details:**
  ```python
  X_train, X_test, y_train, y_test = train_test_split(
      X, y, test_size=0.2, random_state=42, stratify=y
  )
  ```
  - **Training set:** 80,000 rows
  - **Test set:** 20,000 rows (`18,300` class `0`, `1,700` class `1`)
  - `stratify=y` preserves the 91.50% / 8.50% class distribution; `random_state=42` ensures reproducibility.

### Step 3: Mixed-Type Preprocessing & Model Pipeline
- **Layman's Explanation:** Machine learning algorithms only understand numbers, not text labels like `"Female"` or `"former"`. We use a two-lane translator (`ColumnTransformer`):
  1. **Text Lane (`OneHotEncoder`):** Converts each category (such as `smoking_history`) into separate yes/no (`1`/`0`) switches. If an unfamiliar category ever appears in the future, it safely ignores it instead of crashing.
  2. **Number Lane (`StandardScaler`):** Puts all numeric measurements (`age`, `bmi`, `HbA1c_level`, `blood_glucose_level`, etc.) onto the same standardized scale.
  
  Both lanes feed directly into a **100-tree Random Forest** inside a single `Pipeline`, so any new patient record is automatically transformed the exact same way as the training data.
- **Technical Details:**
  ```python
  categorical_cols = ["gender", "smoking_history"]
  numeric_cols = ["age", "hypertension", "heart_disease", "bmi", "HbA1c_level", "blood_glucose_level"]

  preprocessor = ColumnTransformer(
      transformers=[
          ("num", StandardScaler(), numeric_cols),
          ("cat", OneHotEncoder(handle_unknown="ignore"), categorical_cols),
      ]
  )

  model = Pipeline(
      steps=[
          ("preprocessor", preprocessor),
          ("classifier", RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)),
      ]
  )
  ```
  - Fitting the `Pipeline` on `X_train` fits `StandardScaler` ($\mu, \sigma$) and `OneHotEncoder` vocabulary **only on the training split**, preventing any data leakage into `X_test`.

### Step 4: Benchmarking Against Alternative Models
- **Layman's Explanation:** To see how well our Random Forest stacks up, we tested four different algorithms on the exact same 80,000 training patients and 20,000 test patients: **Logistic Regression** (a linear formula), **Decision Tree** (a single flowchart), **Random Forest** (100 parallel voting trees), and **Gradient Boosting** (trees built sequentially to fix earlier mistakes).
- **Technical Details:** Each candidate classifier was paired with the identical `preprocessor` inside `Pipeline([('preprocessor', preprocessor), ('classifier', clf)])` with `random_state=42`.

---

## 4. Results & Evaluation

All metrics below are measured on the **20,000 unseen test patients** (`18,300` No Diabetes, `1,700` Diabetes).

### Headline Metrics (Saved Random Forest Model)

| Metric | Score | Layman's Explanation | Technical Explanation |
| :--- | :--- | :--- | :--- |
| **Accuracy** | **97.01%** (`0.9701`) | Out of 100 patients, the model gets about **97 right** overall. | $\frac{TP + TN}{TP + TN + FP + FN} = 0.9701$ across $n = 20,000$ test samples (vs. 91.50% majority-class baseline). |
| **Precision** (Class `1`) | **94.51%** (`0.9451`) | When the model predicts a patient *has* diabetes, it is right **94.5% of the time** (very few false alarms). | $\frac{TP}{TP + FP} = 0.9451$; high positive predictive value. |
| **Recall / Sensitivity** (Class `1`) | **68.88%** (`0.6888`) | Out of all patients who *actually* have diabetes, the model catches **~69% of them** (and misses ~31%). | $\frac{TP}{TP + FN} = 0.6888$ at the default `0.50` probability threshold. |
| **F1-Score** (Class `1`) | **79.69%** (`0.7969`) | A combined score balancing high precision (94.51%) with moderate recall (68.88%). | Harmonic mean of precision and recall: $2 \cdot \frac{\text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}} = 0.7969$. |
| **ROC-AUC** | **96.04%** (`0.9604`) | If you pick one diabetic patient and one non-diabetic patient at random, there is a **96.04% chance** the model gives the diabetic patient a higher risk score. | Area Under the ROC Curve across all classification thresholds $\tau \in [0, 1]$. |

### Per-Class Classification Report

| Class | Precision | Recall | F1-Score | Support (Test Patients) |
| :--- | :---: | :---: | :---: | :---: |
| **0 — No Diabetes** | 0.97 | 1.00 | 0.98 | 18,300 |
| **1 — Diabetes** | 0.95 | 0.69 | 0.80 | 1,700 |
| **Macro Avg** | 0.96 | 0.84 | 0.89 | 20,000 |
| **Weighted Avg** | 0.97 | 0.97 | 0.97 | 20,000 |

### Interpreting the Precision–Recall Trade-off
- **What the numbers tell us:** The Random Forest is **highly confident and conservative**—it achieves **~100% recall on healthy patients** and **94.51% precision** when flagging diabetes, meaning it almost never raises a false alarm. However, because positive cases make up only 8.5% of the data and the default decision cutoff is `0.50`, it misses roughly **31% of true diabetes cases** (`68.88%` recall).
- **How to tune for medical screening:** Since `model.predict_proba()` already separates the classes very well (**0.9604 ROC-AUC**), lowering the decision threshold below `0.50` (or training with `class_weight="balanced"`) can substantially increase recall if catching every possible diabetic case is prioritized over minimizing false positives.

---

## 5. Candidate Model Comparison

| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Gradient Boosting | **0.9723** | **0.9783** | 0.6894 | **0.8088** | **0.9794** |
| **Random Forest** *(Saved)* | 0.9701 | 0.9451 | 0.6888 | 0.7969 | 0.9604 |
| Logistic Regression | 0.9605 | 0.8587 | 0.6400 | 0.7334 | 0.9625 |
| Decision Tree | 0.9508 | 0.7006 | **0.7365** | 0.7181 | 0.8546 |

### Key Takeaways from the Benchmark
- **Tree Ensembles Lead Overall:** Both **Gradient Boosting** (97.23% accuracy, 0.9794 ROC-AUC) and **Random Forest** (97.01% accuracy, 0.9604 ROC-AUC) outperform a single Decision Tree (95.08% accuracy, 0.8546 ROC-AUC) and Logistic Regression (96.05% accuracy, 0.7334 F1-Score).
- **Random Forest vs. Gradient Boosting:** While **Random Forest** was saved as `diabetes_model.joblib` for fast parallel training (`n_jobs=-1`) and strong generalization, the benchmark shows **Gradient Boosting** slightly outperformed it on every metric on this split (including +0.0190 ROC-AUC and +0.0332 precision), making Gradient Boosting a strong candidate for future model upgrades.
- **Single Decision Tree Behavior:** The single Decision Tree achieved the highest raw recall (`0.7365`) at the cost of much lower precision (`0.7006`) and ROC-AUC (`0.8546`), indicating higher variance / overfitting compared to the ensembles.

---

## 6. Model Persistence & Usage

The trained pipeline is saved as `diabetes_model.joblib`. Because the `ColumnTransformer` (`StandardScaler` + `OneHotEncoder`) is embedded inside the `Pipeline`, you pass raw patient values directly as a `pandas.DataFrame` with the 8 expected column names:

```python
import joblib
import pandas as pd

model = joblib.load("diabetes_model.joblib")

sample_patient = pd.DataFrame([{
    "gender": "Female",
    "age": 55.0,
    "hypertension": 1,
    "heart_disease": 0,
    "smoking_history": "never",
    "bmi": 29.5,
    "HbA1c_level": 7.2,
    "blood_glucose_level": 180,
}])

prediction = model.predict(sample_patient)[0]
probability = model.predict_proba(sample_patient)[0][1]
print(f"Prediction: {prediction} (Diabetes probability: {probability:.2%})")
```

In `diabetes_model.ipynb`, this exact sample patient produces:
```text
Prediction: 1 (Diabetes probability: 98.00%)
```

---

## 7. Disclaimer

This model is built for **educational and decision-support research purposes**. It is **not** a substitute for professional medical diagnosis or clinical judgment.
