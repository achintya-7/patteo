class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.4.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.4.0/patteo-darwin-arm64.tar.gz"
      sha256 "69a13a42140590a053b2152b9e5b89598de648f5af96ebb769202db7bacfb3e0"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.4.0/patteo-darwin-x64.tar.gz"
      sha256 "e855cdf65274d38ae23aef6b5ec1816e69def63681564a56aa6f755bf14a1335"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.4.0/patteo-linux-arm64.tar.gz"
      sha256 "0a9f2fa4597e5a204f3556c271864e9001b0762e04c12fa0094076fac7baa012"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.4.0/patteo-linux-x64.tar.gz"
      sha256 "4760aed4340242065a0237b2b86ff054bd36ef295b23a7b306b9c6520b5bbccb"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
