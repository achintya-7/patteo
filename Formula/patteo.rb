class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.6.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.0/patteo-darwin-arm64.tar.gz"
      sha256 "617d2249e11fa444d654c02dd5832e8b2cddb7c266f5d97efe1aac0366adf596"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.0/patteo-darwin-x64.tar.gz"
      sha256 "04e1fe644d4461eeb85c6a643078ba985532e41b66782b54c5e27176aa99734f"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.0/patteo-linux-arm64.tar.gz"
      sha256 "58fab44fcca0fc76004cd7934edd0fe668b5c4569d9cf20b388739490725c981"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.0/patteo-linux-x64.tar.gz"
      sha256 "423b4f5924362e0c3c16830025259a99792b4b83495bd75c1460e75ce38a5154"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
