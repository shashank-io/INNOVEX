# Heart Disease Prediction Model

This directory contains the end-to-end machine learning workflow, dataset, and trained artifact for predicting the presence of heart disease from 10 clinical and demographic measurements.

---

## Directory Contents

| File | Description |
| :--- | :--- |
| `heart_model.ipynb` | Jupyter notebook containing data exploration, preprocessing, model training, evaluation, benchmarking, and inference testing. |
| `UCI_Heart_Disease_Dataset_Combined.csv` | Combined tabular dataset of **2,943 patient records** and **11 numeric columns** (10 input features + 1 binary target) with **0 missing values**. |
| `heart_model.joblib` | Serialized scikit-learn `Pipeline` (`StandardScaler` + `RandomForestClassifier`) ready for inference. |
| `archive.zip` | Compressed archive of the source dataset. |

---

## 1. The Big Picture (Layman's Summary vs. Technical Summary)

- **In Plain English:** Imagine giving a computer 2,943 past patient checkup records—things like age, blood pressure, cholesterol, chest pain type, and heart rate during exercise—along with whether each patient actually had heart disease. The model studies those patterns so that when a new patient's checkup numbers are entered, it can estimate the likelihood of heart disease. Instead of relying on a single rule, our final model acts like a **committee of 100 independent medical decision-makers** (a Random Forest) that each look at different combinations of symptoms and vote on the final answer.
- **In Technical Terms:** This is a **supervised binary classification** task (`HeartDisease` $\in \{0, 1\}$) trained on `UCI_Heart_Disease_Dataset_Combined.csv` ($N = 2,943$, $d = 10$ numeric features). The final model is a scikit-learn `Pipeline` combining `StandardScaler` feature standardization with a 100-tree `RandomForestClassifier`, evaluated on a stratified 80/20 hold-out test split ($n_{\text{test}} = 589$), achieving **90.49% accuracy**, **93.81% recall**, and **0.9565 ROC-AUC**.

---

## 2. Dataset Overview

The dataset (`UCI_Heart_Disease_Dataset_Combined.csv`) has **2,943 rows** and **11 columns**, with **no missing (`null`) values**.

### Class Balance (Target: `HeartDisease`)
- **Heart Disease (`1`):** 1,614 patients (54.84%)
- **No Heart Disease (`0`):** 1,329 patients (45.16%)

Because the classes are roughly balanced (~55% positive vs. ~45% negative), accuracy is meaningful alongside precision, recall, and ROC-AUC, without requiring aggressive resampling.

### Input Features (10 Numeric Columns)

| Feature | Plain-English Meaning | Technical / Observed Range in Dataset |
| :--- | :--- | :--- |
| `Age` | Patient's age in years | Continuous/integer: `20` to `80` |
| `Sex` | Biological sex (encoded numerically) | Binary: `0`, `1` |
| `ChestPainType` | Category of chest pain reported | Categorical integer: `0`, `1`, `2`, `3` |
| `RestingBP` | Resting blood pressure (mm Hg) | Numeric: `0` to `200` |
| `Cholesterol` | Serum cholesterol level (mg/dl) | Numeric: `0` to `603` |
| `FastingBS` | Whether fasting blood sugar is elevated | Binary: `0`, `1` |
| `RestingECG` | Resting electrocardiogram result category | Categorical integer: `0`, `1`, `2` |
| `MaxHR` | Maximum heart rate achieved | Numeric: `60` to `202` |
| `ExerciseAngina` | Chest pain triggered by exercise | Binary: `0`, `1` |
| `Oldpeak` | ST depression induced by exercise relative to rest | Continuous float: `-2.6` to `6.2` |

> **Data Note:** `RestingBP` and `Cholesterol` include `0` as minimum values in the combined CSV (a known artifact in merged UCI heart disease datasets where unrecorded measurements were encoded as `0`). Tree-based models like Random Forest handle these threshold splits naturally without crashing, though clinical deployment should validate/impute zero-valued vitals.

---

## 3. Modeling Approach (Step-by-Step)

### Step 1: Exploratory Data Analysis (EDA)
- **Layman's Explanation:** Before building any predictor, we inspect the data to make sure nothing is missing, check how many patients have heart disease vs. don't, and look at charts (a correlation heatmap and boxplots of `Age`, `Cholesterol`, and `MaxHR`) to see which measurements differ most between healthy patients and heart disease patients.
- **Technical Details:** Verified zero missing values via `df.isnull().sum()`, plotted class distribution, generated a Pearson correlation matrix (`df.corr()` via `seaborn.heatmap`), and visualized conditional distributions for `Age`, `Cholesterol`, and `MaxHR` grouped by `HeartDisease`.

### Step 2: Train / Test Split (80% / 20%)
- **Layman's Explanation:** To test whether the model truly learned general health patterns—rather than memorizing the training patients—we lock away **20% of the patients (589 records)** as an unseen "final exam" and let the model learn only from the remaining **80% (2,354 records)**. We also ensure both sets have the exact same ratio of healthy vs. heart-disease patients.
- **Technical Details:**
  ```python
  X_train, X_test, y_train, y_test = train_test_split(
      X, y, test_size=0.2, random_state=42, stratify=y
  )
  ```
  - **Training set:** 2,354 rows
  - **Test set:** 589 rows (266 class `0`, 323 class `1`)
  - `stratify=y` preserves the ~54.8% / ~45.2% class ratio across both splits; `random_state=42` guarantees reproducibility.

### Step 3: Preprocessing & Model Pipeline
- **Layman's Explanation:** Different measurements use completely different scales—for example, cholesterol can be `250`, while `Oldpeak` is `1.5`. We first standardize every measurement onto a common scale, then train a **Random Forest** made of 100 decision trees. Each tree asks a series of yes/no questions about the patient's numbers and votes "Heart Disease" or "No Heart Disease." The forest's final prediction is the majority vote (and the percentage of trees voting "yes" gives the probability). Packaging both steps into a single **Pipeline** guarantees that any new patient's data is scaled the exact same way as the training data.
- **Technical Details:**
  ```python
  model = Pipeline(
      steps=[
          ("scaler", StandardScaler()),
          ("classifier", RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)),
      ]
  )
  ```
  - **`StandardScaler`:** Fits mean ($\mu$) and standard deviation ($\sigma$) **only on `X_train`** and transforms $z = (x - \mu) / \sigma$, preventing data leakage from `X_test`. (While tree ensembles are scale-invariant, keeping `StandardScaler` inside the `Pipeline` ensures an identical preprocessing contract across all benchmarked models, including `LogisticRegression`.)
  - **`RandomForestClassifier`:** An ensemble of 100 decorrelated CART decision trees trained with bootstrap aggregation (bagging) and random feature subsampling at each split (`random_state=42`).

### Step 4: Benchmarking Against Alternative Models
- **Layman's Explanation:** Instead of guessing which algorithm works best, we tested four different types of models on the exact same 80/20 split: a simple straight-line formula (**Logistic Regression**), a single flowchart (**Decision Tree**), a committee of 100 trees (**Random Forest**), and a sequential error-correcting team of trees (**Gradient Boosting**).
- **Technical Details:** All four classifiers were wrapped in `Pipeline([('scaler', StandardScaler()), ('classifier', clf)])` with `random_state=42` and evaluated on the identical `X_test` / `y_test` hold-out set.

---

## 4. Results & Evaluation

All metrics below are measured on the **589 unseen test patients** (`266` No Heart Disease, `323` Heart Disease).

### Headline Metrics (Final Random Forest Model)

| Metric | Score | Layman's Explanation | Technical Explanation |
| :--- | :--- | :--- | :--- |
| **Accuracy** | **90.49%** (`0.9049`) | Out of 100 patients, the model gets about **90 to 91 right**. | $\frac{TP + TN}{TP + TN + FP + FN} = 0.9049$ across $n = 589$ test samples. |
| **Precision** (Class `1`) | **89.38%** (`0.8938`) | When the model flags someone as having heart disease, it is right **~89% of the time**. | $\frac{TP}{TP + FP} = 0.8938$; low false-alarm rate among positive predictions. |
| **Recall / Sensitivity** (Class `1`) | **93.81%** (`0.9381`) | Out of all patients who *actually* have heart disease, the model successfully catches **~94% of them**. | $\frac{TP}{TP + FN} = 0.9381$; minimizes dangerous false negatives (missed diagnoses). |
| **F1-Score** (Class `1`) | **91.54%** (`0.9154`) | A single combined score balancing "catching sick patients" and "avoiding false alarms." | Harmonic mean of precision and recall: $2 \cdot \frac{\text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}} = 0.9154$. |
| **ROC-AUC** | **95.65%** (`0.9565`) | If you pick one sick patient and one healthy patient at random, there is a **95.65% chance** the model assigns a higher risk score to the sick patient. | Area Under the Receiver Operating Characteristic Curve across all classification thresholds $\tau \in [0, 1]$. |

### Per-Class Classification Report

| Class | Precision | Recall | F1-Score | Support (Test Patients) |
| :--- | :---: | :---: | :---: | :---: |
| **0 — No Heart Disease** | 0.92 | 0.86 | 0.89 | 266 |
| **1 — Heart Disease** | 0.89 | 0.94 | 0.92 | 323 |
| **Macro Avg** | 0.91 | 0.90 | 0.90 | 589 |
| **Weighted Avg** | 0.91 | 0.90 | 0.90 | 589 |

**Why this balance matters in healthcare:** Missing a real heart disease case (a *false negative*) is far riskier than flagging a healthy person for a follow-up check (a *false positive*). The Random Forest naturally achieves **94% recall** on the positive class (`1`), meaning very few at-risk patients slip through undetected, while still maintaining **89% precision**.

---

## 5. Candidate Model Comparison

| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Random Forest** *(Selected)* | **0.9049** | **0.8938** | **0.9381** | **0.9154** | **0.9565** |
| Decision Tree | 0.8489 | 0.8634 | 0.8607 | 0.8620 | 0.8476 |
| Gradient Boosting | 0.7912 | 0.8049 | 0.8173 | 0.8111 | 0.8710 |
| Logistic Regression | 0.7131 | 0.7225 | 0.7740 | 0.7474 | 0.7775 |

### Key Takeaways from the Benchmark
- **Why Logistic Regression struggled (71.31% accuracy):** Logistic Regression draws a single straight boundary through the data. Heart disease risk depends on **non-linear combinations** of factors (e.g., high `Oldpeak` combined with `ExerciseAngina` and specific `ChestPainType` values), which a linear model cannot capture well.
- **Why Random Forest beat a single Decision Tree (90.49% vs. 84.89%):** A single Decision Tree tends to overfit to quirks in the training data. Averaging 100 trees trained on random subsets of patients and features dramatically reduces variance and boosts ROC-AUC from **0.8476 to 0.9565**.
- **Why Random Forest outperformed default Gradient Boosting (90.49% vs. 79.12%):** With default hyperparameters (`max_depth=3`, `learning_rate=0.1`), Gradient Boosting underfit the complex interactions in this combined dataset compared to deep bagged trees in Random Forest.

---

## 6. Model Persistence & Usage

The trained pipeline is saved as `heart_model.joblib`. Because the `StandardScaler` is embedded inside the `Pipeline`, you pass raw (unscaled) patient values directly as a `pandas.DataFrame` with the 10 expected column names:

```python
import joblib
import pandas as pd

model = joblib.load("heart_model.joblib")

sample_patient = pd.DataFrame([{
    "Age": 58,
    "Sex": 1,
    "ChestPainType": 1,
    "RestingBP": 140,
    "Cholesterol": 250,
    "FastingBS": 1,
    "RestingECG": 0,
    "MaxHR": 135,
    "ExerciseAngina": 1,
    "Oldpeak": 2.3,
}])

prediction = model.predict(sample_patient)[0]
probability = model.predict_proba(sample_patient)[0][1]
print(f"Prediction: {prediction} (Heart disease probability: {probability:.2%})")
```

In `heart_model.ipynb`, this exact sample patient produces:
```text
Prediction: 0 (Heart disease probability: 42.00%)
```
*(Since 42.00% is below the default 50% decision threshold, the predicted class is `0`, while the probability score still communicates moderate borderline risk.)*

---

## 7. Disclaimer

This model is built for **educational and decision-support research purposes** using the combined UCI heart disease dataset. It is **not** a substitute for professional medical diagnosis or clinical judgment.
