class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.6.1"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.1/patteo-darwin-arm64.tar.gz"
      sha256 "9061b40029622c9774216a7412927e583cd6cafc049ceae89b2572ba32f6671e"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.1/patteo-darwin-x64.tar.gz"
      sha256 "bab910d1290318d02d09f41a0ac688fdb7e5d8b7fa37ce05540cb7f3533312a4"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.1/patteo-linux-arm64.tar.gz"
      sha256 "a183571186446b3d762a4436264070bf2e9e7a28c90cfa3c133a8531ed4c2aa1"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.6.1/patteo-linux-x64.tar.gz"
      sha256 "e62f56d9b25ac36b0e964f2a105550c1f8947e040b2c2047ade84386c325ffe7"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
