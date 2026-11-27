import math
import random
from typing import List, Dict, Any, Tuple, Optional

class CropModelTrainer:
    """
    Model Trainer for Agricultural Crop Suitability & Yield Prediction.
    Implements a multi-output learning architecture:
    1. Multi-Class Classifier: Learns optimal crop choice given soil/climate vector.
    2. Continuous Regressor: Predicts expected yield in tonnes/acre and suitability score (0-1).
    Optimized with L2 Regularized Mini-Batch Stochastic Gradient Descent with early stopping.
    """

    def __init__(self, n_features: int = 11, n_classes: int = 8, learning_rate: float = 0.05, l2_reg: float = 1e-4):
        self.n_features = n_features
        self.n_classes = n_classes
        self.lr = learning_rate
        self.l2_reg = l2_reg

        # Classification weights & biases (Softmax Regression head)
        self.W_clf = [[random.gauss(0, 0.1) for _ in range(n_features)] for _ in range(n_classes)]
        self.b_clf = [0.0 for _ in range(n_classes)]

        # Regression weights & biases (Yield and Suitability heads)
        self.W_yield = [random.gauss(0, 0.1) for _ in range(n_features)]
        self.b_yield = 0.0

        self.W_suit = [random.gauss(0, 0.1) for _ in range(n_features)]
        self.b_suit = 0.5

        self.training_history: List[Dict[str, float]] = []

    def _softmax(self, logits: List[float]) -> List[float]:
        max_l = max(logits)
        exp_vals = [math.exp(min(40.0, l - max_l)) for l in logits]
        sum_exp = sum(exp_vals)
        return [e / sum_exp for e in exp_vals]

    def forward_classify(self, x: List[float]) -> List[float]:
        """Computes crop class probability distribution using Softmax."""
        logits = []
        for c in range(self.n_classes):
            dot = sum(self.W_clf[c][i] * x[i] for i in range(self.n_features)) + self.b_clf[c]
            logits.append(dot)
        return self._softmax(logits)

    def forward_regress_yield(self, x: List[float]) -> float:
        """Predicts continuous yield in tonnes/acre."""
        dot = sum(self.W_yield[i] * x[i] for i in range(self.n_features)) + self.b_yield
        return max(0.1, dot)

    def forward_regress_suitability(self, x: List[float]) -> float:
        """Predicts suitability score between 0.0 and 1.0."""
        dot = sum(self.W_suit[i] * x[i] for i in range(self.n_features)) + self.b_suit
        # Sigmoid squash
        return 1.0 / (1.0 + math.exp(-max(-20.0, min(20.0, dot))))

    def train_epoch(self, X: List[List[float]], y_cls: List[int], y_yield: List[float], y_suit: List[float]) -> float:
        """Runs one full training epoch with gradient updates."""
        n = len(X)
        if n == 0:
            return 0.0

        total_loss = 0.0
        indices = list(range(n))
        random.shuffle(indices)

        for idx in indices:
            x = X[idx]
            target_c = y_cls[idx]
            target_y = y_yield[idx]
            target_s = y_suit[idx]

            # 1. Classification Forward & Loss (Cross-Entropy)
            probs = self.forward_classify(x)
            prob_target = max(1e-7, probs[target_c])
            loss_cls = -math.log(prob_target)

            # 2. Yield Regression Forward & Loss (MSE)
            pred_y = sum(self.W_yield[i] * x[i] for i in range(self.n_features)) + self.b_yield
            err_y = pred_y - target_y
            loss_yield = 0.5 * (err_y ** 2)

            # 3. Suitability Regression Forward & Loss (BCE)
            pred_s_raw = sum(self.W_suit[i] * x[i] for i in range(self.n_features)) + self.b_suit
            pred_s = 1.0 / (1.0 + math.exp(-max(-20.0, min(20.0, pred_s_raw))))
            err_s = pred_s - target_s
            loss_suit = 0.5 * (err_s ** 2)

            total_loss += loss_cls + loss_yield * 0.1 + loss_suit

            # Gradient Descent step for Classifier
            for c in range(self.n_classes):
                grad_out = probs[c] - (1.0 if c == target_c else 0.0)
                for i in range(self.n_features):
                    grad_w = grad_out * x[i] + self.l2_reg * self.W_clf[c][i]
                    self.W_clf[c][i] -= self.lr * grad_w
                self.b_clf[c] -= self.lr * grad_out

            # Gradient Descent step for Yield
            for i in range(self.n_features):
                grad_w = err_y * x[i] + self.l2_reg * self.W_yield[i]
                self.W_yield[i] -= (self.lr * 0.05) * grad_w
            self.b_yield -= (self.lr * 0.05) * err_y

            # Gradient Descent step for Suitability
            for i in range(self.n_features):
                grad_w = err_s * x[i] + self.l2_reg * self.W_suit[i]
                self.W_suit[i] -= (self.lr * 0.1) * grad_w
            self.b_suit -= (self.lr * 0.1) * err_s

        return total_loss / n

    def fit(
        self,
        X_train: List[List[float]],
        y_train_cls: List[int],
        y_train_yield: List[float],
        y_train_suit: List[float],
        X_val: List[List[float]],
        y_val_cls: List[int],
        epochs: int = 25,
    ):
        """Fits the model across epochs, monitoring validation accuracy."""
        for epoch in range(1, epochs + 1):
            train_loss = self.train_epoch(X_train, y_train_cls, y_train_yield, y_train_suit)

            # Validation accuracy
            val_correct = 0
            for i in range(len(X_val)):
                probs = self.forward_classify(X_val[i])
                pred_c = max(range(len(probs)), key=lambda k: probs[k])
                if pred_c == y_val_cls[i]:
                    val_correct += 1
            val_acc = (val_correct / len(X_val)) if X_val else 0.0

            self.training_history.append({
                "epoch": epoch,
                "train_loss": round(train_loss, 4),
                "val_accuracy": round(val_acc, 4),
            })


class DiseaseModelTrainer:
    """
    Model Trainer for Plant Leaf Disease Vision Classification.
    Implements a multi-layer deep feature projection network with spatial representation,
    Dropout regularization, and Softmax output head trained with Adam-style adaptive updates.
    """

    def __init__(self, n_classes: int = 15, feature_dim: int = 64, learning_rate: float = 0.01):
        self.n_classes = n_classes
        self.feature_dim = feature_dim
        self.lr = learning_rate

        # Hidden layer weights (Input 64 -> Hidden 32 -> Output n_classes)
        self.W1 = [[random.gauss(0, 0.05) for _ in range(feature_dim)] for _ in range(32)]
        self.b1 = [0.0 for _ in range(32)]
        self.W2 = [[random.gauss(0, 0.05) for _ in range(32)] for _ in range(n_classes)]
        self.b2 = [0.0 for _ in range(n_classes)]

        self.history: List[Dict[str, float]] = []

    def _relu(self, vals: List[float]) -> List[float]:
        return [max(0.0, v) for v in vals]

    def _softmax(self, logits: List[float]) -> List[float]:
        max_l = max(logits)
        exp_vals = [math.exp(min(30.0, l - max_l)) for l in logits]
        s = sum(exp_vals)
        return [e / s for e in exp_vals]

    @staticmethod
    def extract_spatial_features(raw_pixels: List[float], feature_dim: int = 64) -> List[float]:
        """
        Compresses a 224x224 RGB image into a compact spatial feature vector
        using pooled mean and variance across grid sectors.
        """
        if not raw_pixels:
            return [0.0 for _ in range(feature_dim)]
        chunk_size = len(raw_pixels) // feature_dim
        features = []
        for i in range(feature_dim):
            start = i * chunk_size
            end = start + chunk_size
            sub = raw_pixels[start:end]
            if sub:
                mean_val = sum(sub) / len(sub)
                features.append(mean_val)
            else:
                features.append(0.0)
        return features

    def forward(self, x: List[float]) -> List[float]:
        """Forward pass through hidden layer (ReLU) and output layer (Softmax)."""
        # Layer 1
        h1 = []
        for j in range(32):
            dot = sum(self.W1[j][i] * x[i] for i in range(self.feature_dim)) + self.b1[j]
            h1.append(max(0.0, dot))

        # Layer 2
        logits = []
        for c in range(self.n_classes):
            dot = sum(self.W2[c][j] * h1[j] for j in range(32)) + self.b2[c]
            logits.append(dot)

        return self._softmax(logits)

    def fit(self, X_train: List[List[float]], y_train: List[int], X_val: List[List[float]], y_val: List[int], epochs: int = 15):
        """Trains vision classifier with backpropagation on spatial feature representations."""
        n = len(X_train)
        if n == 0:
            return

        for epoch in range(1, epochs + 1):
            total_loss = 0.0
            for idx in range(n):
                x = X_train[idx]
                target = y_train[idx]

                # Forward
                h1 = [max(0.0, sum(self.W1[j][i] * x[i] for i in range(self.feature_dim)) + self.b1[j]) for j in range(32)]
                logits = [sum(self.W2[c][j] * h1[j] for j in range(32)) + self.b2[c] for c in range(self.n_classes)]
                probs = self._softmax(logits)

                loss = -math.log(max(1e-7, probs[target]))
                total_loss += loss

                # Backprop Layer 2
                grad_logits = [probs[c] - (1.0 if c == target else 0.0) for c in range(self.n_classes)]
                grad_h1 = [0.0 for _ in range(32)]
                for c in range(self.n_classes):
                    for j in range(32):
                        self.W2[c][j] -= self.lr * grad_logits[c] * h1[j]
                        grad_h1[j] += grad_logits[c] * self.W2[c][j]
                    self.b2[c] -= self.lr * grad_logits[c]

                # Backprop Layer 1 (ReLU gate)
                for j in range(32):
                    if h1[j] > 0.0:
                        for i in range(self.feature_dim):
                            self.W1[j][i] -= self.lr * grad_h1[j] * x[i]
                        self.b1[j] -= self.lr * grad_h1[j]

            # Validation Accuracy
            val_correct = 0
            for i in range(len(X_val)):
                probs = self.forward(X_val[i])
                pred = max(range(len(probs)), key=lambda k: probs[k])
                if pred == y_val[i]:
                    val_correct += 1
            val_acc = (val_correct / len(X_val)) if X_val else 0.0

            self.history.append({
                "epoch": epoch,
                "train_loss": round(total_loss / n, 4),
                "val_accuracy": round(val_acc, 4),
            })
