class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.5.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.5.0/patteo-darwin-arm64.tar.gz"
      sha256 "fb5db27b15fcf7e6b5c8909ce294682952297cdb8d619723ec649cb16f1a9142"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.5.0/patteo-darwin-x64.tar.gz"
      sha256 "c60062b7f2b779829e5d462ca9e131ea7b23ef28cf648a3734fa99ad994ced4d"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.5.0/patteo-linux-arm64.tar.gz"
      sha256 "960ad41f1b6f3afbcc55f672a86e261693b7539fa76d544e23aecb4a980be89b"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.5.0/patteo-linux-x64.tar.gz"
      sha256 "352ec5d5f2fe272869f6c73a02ff549704db2c8f087324ea4287d04f53e3b94c"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
