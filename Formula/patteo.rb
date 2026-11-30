class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.3.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.3.0/patteo-darwin-arm64.tar.gz"
      sha256 "4fc71af061fc10e37d496016bcf1000e7b1c095528484f076e964cb3bb774c89"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.3.0/patteo-darwin-x64.tar.gz"
      sha256 "bd70a8c8c46bc82d2c7a9fc4d7266a18e025e946cd7f2c6883230d27064ab2ea"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.3.0/patteo-linux-arm64.tar.gz"
      sha256 "763b13b703f8efff72eed6cf05882fed3b38a59ff2911f104ae66830ad3c066f"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.3.0/patteo-linux-x64.tar.gz"
      sha256 "65111cd6d3c58f3d70d41674ad49b252fe1834871eb04e3e44a190d73df6eeb4"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
