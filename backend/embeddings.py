"""CPU-only MiniLM inference for small instances."""
from functools import lru_cache

import numpy as np
from tokenizers import Tokenizer

from .storage import ROOT


def model_file(name):
    local = ROOT / "model" / name.split("/")[-1]
    if local.is_file():
        return str(local)
    from huggingface_hub import hf_hub_download
    return hf_hub_download("sentence-transformers/all-MiniLM-L6-v2", name,
                           cache_dir=str(ROOT / "cache"))


class MiniLM:
    max_seq_length = 256

    def __init__(self):
        import onnxruntime as ort
        self.tokenizer = Tokenizer.from_file(model_file("tokenizer.json"))
        # Indexing needs offsets for the entire document, including later chunks.
        self.tokenizer.no_truncation()
        self.tokenizer.no_padding()
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        options.enable_cpu_mem_arena = False
        options.enable_mem_pattern = False
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_DISABLE_ALL
        self.session = ort.InferenceSession(model_file("onnx/model.onnx"), options,
                                            providers=["CPUExecutionProvider"])

    def encode(self, text):
        ids = self.tokenizer.encode(text).ids
        if len(ids) > self.max_seq_length:
            ids = ids[:self.max_seq_length - 1] + ids[-1:]
        tokens = np.asarray([ids], dtype=np.int64)
        # One unpadded passage at a time bounds memory for large uploads.
        hidden = self.session.run(None, {
            "input_ids": tokens, "attention_mask": np.ones_like(tokens),
            "token_type_ids": np.zeros_like(tokens),
        })[0]
        vector = hidden[0].mean(axis=0)
        return vector / max(np.linalg.norm(vector), 1e-12)


@lru_cache(maxsize=1)
def encoder():
    return MiniLM()


if __name__ == "__main__":
    model_file("tokenizer.json")
    model_file("onnx/model.onnx")
